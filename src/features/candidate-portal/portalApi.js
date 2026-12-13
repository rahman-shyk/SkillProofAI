const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_SIZE_LIMIT = 25 * 1024 * 1024;
const ACTIVE_INVITATION_STATUSES = new Set(["pending", "opened", "started"]);

function requireUuid(value, label) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new Error(`${label} is missing or invalid.`);
  }
}

function throwPortalError(error) {
  if (error.code === "42501") throw new Error("You don't have permission to access this item.");
  if (error.code === "P0001") throw new Error(error.message);
  throw error;
}

export async function claimInvitation(supabase, token) {
  if (typeof token !== "string" || !token.trim()) throw new Error("Invitation link is invalid.");
  const { data, error } = await supabase.rpc("claim_invitation", { p_token: token });
  if (error) throwPortalError(error);
  requireUuid(data, "Invitation ID");
  return data;
}

export async function listMyInvitations(supabase) {
  const { data: invitations, error } = await supabase.from("invitations")
    .select("id,organization_id,application_id,assessment_id,candidate_id,status,sent_at,opened_at,completed_at,expires_at")
    .order("sent_at", { ascending: false });
  if (error) throwPortalError(error);
  if (!invitations.length) return [];

  const invitationIds = invitations.map(invitation => invitation.id);
  const assessmentIds = [...new Set(invitations.map(invitation => invitation.assessment_id))];
  const [{ data: assessments, error: assessmentsError }, { data: submissions, error: submissionsError }] = await Promise.all([
    supabase.from("assessments").select("id,title,duration_minutes,job_id")
      .in("id", assessmentIds),
    supabase.from("submissions").select("id,invitation_id,status,started_at,submitted_at")
      .in("invitation_id", invitationIds).order("started_at", { ascending: false }),
  ]);
  if (assessmentsError) throwPortalError(assessmentsError);
  if (submissionsError) throwPortalError(submissionsError);

  const jobsById = new Map();
  const jobIds = [...new Set(assessments.map(assessment => assessment.job_id))];
  if (jobIds.length) {
    const { data: jobs, error: jobsError } = await supabase.from("jobs")
      .select("id,title").in("id", jobIds);
    if (jobsError) throwPortalError(jobsError);
    for (const job of jobs) jobsById.set(job.id, job);
  }

  const assessmentsById = new Map(assessments.map(assessment => [assessment.id, assessment]));
  const submissionByInvitation = new Map();
  for (const submission of submissions) {
    if (!submissionByInvitation.has(submission.invitation_id)) {
      submissionByInvitation.set(submission.invitation_id, submission);
    }
  }

  const now = Date.now();
  return invitations.map(invitation => {
    const assessment = assessmentsById.get(invitation.assessment_id) ?? null;
    const submission = submissionByInvitation.get(invitation.id) ?? null;
    const expired = ACTIVE_INVITATION_STATUSES.has(invitation.status)
      && new Date(invitation.expires_at).getTime() < now;
    return {
      ...invitation,
      display_status: expired ? "expired" : invitation.status,
      assessment,
      job: assessment ? jobsById.get(assessment.job_id) ?? null : null,
      submission,
    };
  });
}

export async function getAssessmentForRun(supabase, invitationId) {
  requireUuid(invitationId, "Invitation ID");
  const { data: invitation, error: invitationError } = await supabase.from("invitations")
    .select("id,organization_id,candidate_id,assessment_id,status,expires_at")
    .eq("id", invitationId).maybeSingle();
  if (invitationError) throwPortalError(invitationError);
  if (!invitation) return null;

  const { data: assessment, error: assessmentError } = await supabase.from("assessments")
    .select("id,organization_id,job_id,title,description,instructions,duration_minutes,status")
    .eq("id", invitation.assessment_id).maybeSingle();
  if (assessmentError) throwPortalError(assessmentError);
  if (!assessment) return null;

  const [{ data: tasks, error: tasksError }, { data: job, error: jobError }] = await Promise.all([
    supabase.from("assessment_tasks")
      .select("id,assessment_id,position,title,prompt,task_type,language,starter_code,options,max_points")
      .eq("assessment_id", assessment.id).order("position", { ascending: true }),
    supabase.from("jobs").select("id,title").eq("id", assessment.job_id).maybeSingle(),
  ]);
  if (tasksError) throwPortalError(tasksError);
  if (jobError) throwPortalError(jobError);
  return { invitation, assessment, tasks, job };
}

export async function startAssessment(supabase, invitationId) {
  requireUuid(invitationId, "Invitation ID");
  const { data, error } = await supabase.rpc("start_assessment", { p_invitation: invitationId });
  if (error) throwPortalError(error);
  requireUuid(data, "Submission ID");
  return data;
}

export async function getSubmission(supabase, submissionId) {
  requireUuid(submissionId, "Submission ID");
  const { data, error } = await supabase.from("submissions")
    .select("id,organization_id,invitation_id,candidate_id,attempt_no,status,started_at,submitted_at,auto_submitted,time_spent_seconds")
    .eq("id", submissionId).maybeSingle();
  if (error) throwPortalError(error);
  return data;
}

export async function listAnswers(supabase, submissionId) {
  requireUuid(submissionId, "Submission ID");
  const { data, error } = await supabase.from("submission_answers")
    .select("id,submission_id,task_id,answer_text,answer_code,language,selected_options,repo_url,saved_at,updated_at,submission_files(id,storage_path,file_name,mime_type,size_bytes,uploaded_at)")
    .eq("submission_id", submissionId);
  if (error) throwPortalError(error);
  return data;
}

export async function saveAnswer(supabase, answer) {
  requireUuid(answer?.submission_id, "Submission ID");
  requireUuid(answer?.task_id, "Task ID");
  const row = {
    submission_id: answer.submission_id,
    task_id: answer.task_id,
    answer_text: answer.answer_text ?? null,
    answer_code: answer.answer_code ?? null,
    language: answer.language ?? null,
    selected_options: answer.selected_options ?? null,
    repo_url: answer.repo_url ?? null,
  };
  const { data, error } = await supabase.from("submission_answers")
    .upsert(row, { onConflict: "submission_id,task_id" })
    .select("id").single();
  if (error) throwPortalError(error);
  return data;
}

function safeFileName(name) {
  const clean = String(name).replace(/[\\/]/g, "_").replace(/[^\w .()-]/g, "_").trim()
    .replace(/\s+/g, "_").replace(/^\.+/, "").slice(0, 120);
  return clean || "upload";
}

export async function uploadSubmissionFile(supabase, { submission, taskId, file, answer }) {
  requireUuid(submission?.id, "Submission ID");
  requireUuid(submission?.organization_id, "Organization ID");
  requireUuid(submission?.candidate_id, "Candidate ID");
  requireUuid(taskId, "Task ID");
  if (typeof File === "undefined" || !(file instanceof File)) throw new Error("Choose a file to upload.");
  if (file.size > FILE_SIZE_LIMIT) throw new Error("Files must be 25 MB or smaller.");

  const savedAnswer = await saveAnswer(supabase, {
    ...answer,
    submission_id: submission.id,
    task_id: taskId,
  });
  const storagePath = [
    submission.organization_id,
    submission.candidate_id,
    submission.id,
    taskId,
    `${crypto.randomUUID()}-${safeFileName(file.name)}`,
  ].join("/");

  const { error: uploadError } = await supabase.storage.from("submission-files")
    .upload(storagePath, file, { upsert: false, contentType: file.type || undefined });
  if (uploadError) throwPortalError(uploadError);

  const { data, error } = await supabase.from("submission_files").insert({
    answer_id: savedAnswer.id,
    storage_path: storagePath,
    file_name: file.name,
    mime_type: file.type || null,
    size_bytes: file.size,
  }).select("id,storage_path,file_name,mime_type,size_bytes,uploaded_at").single();
  if (error) {
    const { error: cleanupError } = await supabase.storage.from("submission-files").remove([storagePath]);
    if (cleanupError) console.error("Could not remove an orphaned submission upload:", cleanupError);
    throwPortalError(error);
  }
  return data;
}

export async function submitAssessment(supabase, submissionId) {
  requireUuid(submissionId, "Submission ID");
  const { error } = await supabase.rpc("submit_assessment", { p_submission: submissionId });
  if (error) throwPortalError(error);

  void supabase.functions.invoke("evaluate-submission", {
    body: { submission_id: submissionId },
  }).then(({ error: evaluationError }) => {
    if (evaluationError) console.error("Could not start submission evaluation:", evaluationError);
  }).catch(error => console.error("Could not start submission evaluation:", error));
}

export async function listMyFeedback(supabase) {
  const { data, error } = await supabase.rpc("my_released_feedback");
  if (error) throwPortalError(error);
  return data ?? [];
}

export async function getUnreadFeedbackCount(supabase) {
  const { count, error } = await supabase.from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("type", "feedback.released")
    .is("read_at", null);
  if (error) throwPortalError(error);
  return count ?? 0;
}

export async function markFeedbackNotificationsRead(supabase) {
  const { error } = await supabase.from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("type", "feedback.released")
    .is("read_at", null);
  if (error) throwPortalError(error);
}
