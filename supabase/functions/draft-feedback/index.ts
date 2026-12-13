import { z } from "npm:zod";
import { serviceClient, userClient } from "../_shared/clients.ts";
import { handleOptions, json } from "../_shared/cors.ts";
import { draftFeedback } from "../_shared/feedback.ts";

const RequestSchema = z.object({ evaluation_id: z.string().uuid() }).strict();
const REVIEWER_ROLES = ["owner", "admin", "recruiter", "hiring_manager", "technical_reviewer"];
const PROMPT_VERSION = "feedback-v1";

function failure(message: string, status: number): Response {
  return json({ error: message }, status);
}

Deno.serve(async request => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;
  if (request.method !== "POST") return failure("Method not allowed.", 405);

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return failure("Request body must be valid JSON.", 400);
  }
  const parsed = RequestSchema.safeParse(payload);
  if (!parsed.success) return failure("A valid evaluation_id is required.", 400);

  let user: ReturnType<typeof userClient>;
  try {
    user = userClient(request);
  } catch {
    return failure("Authentication is required.", 401);
  }
  const { data: authData, error: authError } = await user.auth.getUser();
  if (authError || !authData.user) return failure("Authentication is required.", 401);

  const { data: evaluation, error: evaluationError } = await user.from("evaluations")
    .select("id,organization_id,submission_id,is_current")
    .eq("id", parsed.data.evaluation_id).eq("is_current", true).maybeSingle();
  if (evaluationError) {
    console.error("draft-feedback evaluation lookup failed:", evaluationError.code);
    return failure(evaluationError.code === "42501" ? "Evaluation not found." : "Could not load the evaluation.", evaluationError.code === "42501" ? 404 : 500);
  }
  if (!evaluation) return failure("Evaluation not found.", 404);

  const { data: membership, error: membershipError } = await user.from("organization_members")
    .select("role").eq("organization_id", evaluation.organization_id)
    .eq("profile_id", authData.user.id).maybeSingle();
  if (membershipError || !membership || !REVIEWER_ROLES.includes(membership.role)) {
    return failure("Evaluation not found.", 404);
  }

  const { data: submission, error: submissionError } = await user.from("submissions")
    .select("id,organization_id,invitation_id")
    .eq("id", evaluation.submission_id).maybeSingle();
  if (submissionError || !submission || submission.organization_id !== evaluation.organization_id) {
    return failure("Evaluation not found.", 404);
  }
  const { data: invitation, error: invitationError } = await user.from("invitations")
    .select("id,organization_id,assessment_id")
    .eq("id", submission.invitation_id).maybeSingle();
  if (invitationError || !invitation || invitation.organization_id !== evaluation.organization_id) {
    return failure("Evaluation not found.", 404);
  }

  const [{ data: assessment, error: assessmentError }, { data: insightRows, error: insightsError }] = await Promise.all([
    user.from("assessments").select("id,organization_id,job_id,title")
      .eq("id", invitation.assessment_id).maybeSingle(),
    user.from("evaluation_insights").select("kind,body,position")
      .eq("evaluation_id", evaluation.id).order("position", { ascending: true }),
  ]);
  if (assessmentError || !assessment || assessment.organization_id !== evaluation.organization_id) {
    return failure("Evaluation not found.", 404);
  }
  if (insightsError) {
    console.error("draft-feedback insights lookup failed:", insightsError.code);
    return failure("Could not load evaluation observations.", 500);
  }
  const { data: job, error: jobError } = await user.from("jobs")
    .select("id,organization_id,title").eq("id", assessment.job_id).maybeSingle();
  if (jobError || !job || job.organization_id !== evaluation.organization_id) {
    return failure("Evaluation not found.", 404);
  }

  let service: ReturnType<typeof serviceClient>;
  try {
    service = serviceClient();
  } catch (error) {
    console.error("draft-feedback service client unavailable:", error instanceof Error ? error.name : "unknown error");
    return failure("Feedback generation is temporarily unavailable.", 500);
  }

  const { data: run, error: runError } = await user.from("ai_runs").insert({
    organization_id: evaluation.organization_id,
    requested_by: authData.user.id,
    purpose: "feedback_summary",
    status: "running",
    subject_type: "evaluation",
    subject_id: evaluation.id,
    prompt_version: PROMPT_VERSION,
    input: { evaluation_id: evaluation.id },
  }).select("id").single();
  if (runError || !run) {
    console.error("draft-feedback audit insert failed:", runError?.code ?? "no row returned");
    return failure("Could not start feedback generation.", 500);
  }

  const startedAt = Date.now();
  let usage: { model: string | null; tokensIn: number; tokensOut: number } = {
    model: null,
    tokensIn: 0,
    tokensOut: 0,
  };
  try {
    const body = await draftFeedback({
      jobTitle: job.title,
      assessmentTitle: assessment.title,
      strengths: (insightRows ?? []).filter(row => row.kind === "strength").slice(0, 8).map(row => row.body),
      improvements: (insightRows ?? []).filter(row => row.kind === "improvement").slice(0, 8).map(row => row.body),
      onUsage: result => { usage = result; },
    });
    const { data: finalized, error: finalizeError } = await service.from("ai_runs").update({
      status: "succeeded",
      output: { body },
      model: usage.model,
      prompt_version: PROMPT_VERSION,
      tokens_in: usage.tokensIn,
      tokens_out: usage.tokensOut,
      latency_ms: Date.now() - startedAt,
      completed_at: new Date().toISOString(),
    }).eq("id", run.id).select("id").maybeSingle();
    if (finalizeError || !finalized) throw new Error("Could not finalize the feedback audit record.");
    return json({ body });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Feedback generation failed.";
    const { data: failedRun, error: updateError } = await service.from("ai_runs").update({
      status: "failed",
      error: errorMessage.slice(0, 2000),
      model: usage.model,
      prompt_version: PROMPT_VERSION,
      tokens_in: usage.tokensIn,
      tokens_out: usage.tokensOut,
      latency_ms: Date.now() - startedAt,
      completed_at: new Date().toISOString(),
    }).eq("id", run.id).select("id").maybeSingle();
    if (updateError || !failedRun) console.error("draft-feedback failure audit update failed:", updateError?.code ?? "no row returned");
    console.error("draft-feedback generation failed:", error instanceof Error ? error.name : "unknown error");
    return failure("Could not generate feedback. Please try again.", 500);
  }
});
