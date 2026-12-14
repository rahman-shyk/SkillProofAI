import { handleOptions, json } from "../_shared/cors.ts";
import { userClient } from "../_shared/clients.ts";

type RequestBody = { invitation_id: string; token: string };
type InvitationRow = {
  id: string;
  organization_id: string;
  application_id: string;
  candidate_id: string;
  email: string;
  token_hash: string;
  status: string;
  message: string | null;
  expires_at: string;
  assessments: { title: string; duration_minutes: number } | { title: string; duration_minutes: number }[] | null;
};
type ApplicationRow = { job_id: string; jobs: { title: string } | { title: string }[] | null };
type OrganizationRow = { name: string };
type CandidateRow = { full_name: string };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVE_STATUSES = new Set(["pending", "opened", "started"]);

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

function safeSubject(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function textBody({
  name, company, jobTitle, assessmentTitle, minutes, expiry, message, link, email,
}: {
  name: string;
  company: string;
  jobTitle: string;
  assessmentTitle: string;
  minutes: number;
  expiry: string;
  message: string;
  link: string;
  email: string;
}): string {
  return [
    `Hello ${name},`,
    `${company} invited you to complete an assessment for ${jobTitle}.`,
    `Assessment: ${assessmentTitle}`,
    `Time limit: ${minutes} minutes`,
    `This invitation expires: ${expiry}`,
    message ? `Message from the hiring team:\n${message}` : "",
    `Start your assessment: ${link}`,
    `Sign in or create an account with this email address (${email}).`,
  ].filter(Boolean).join("\n\n");
}

function htmlBody(values: Parameters<typeof textBody>[0]): string {
  const message = values.message
    ? `<section><strong>Message from the hiring team</strong><p>${escapeHtml(values.message).replace(/\r?\n/g, "<br>")}</p></section>`
    : "";
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#18243a;line-height:1.55">
    <h1>You’re invited to complete an assessment</h1>
    <p>Hello ${escapeHtml(values.name)},</p>
    <p><strong>${escapeHtml(values.company)}</strong> invited you to complete an assessment for <strong>${escapeHtml(values.jobTitle)}</strong>.</p>
    <p>Assessment: ${escapeHtml(values.assessmentTitle)}<br>Time limit: ${values.minutes} minutes<br>Expires: ${escapeHtml(values.expiry)}</p>
    ${message}
    <p><a href="${escapeHtml(values.link)}" style="display:inline-block;padding:12px 18px;background:#315fea;color:#fff;text-decoration:none;border-radius:8px">Open assessment</a></p>
    <p>Sign in or create an account with this email address (${escapeHtml(values.email)}).</p>
  </body></html>`;
}

Deno.serve(async (request: Request) => {
  const preflight = handleOptions(request);
  if (preflight) return preflight;
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!request.headers.get("Authorization")) return json({ error: "Authentication required." }, 401);

  let supabase: ReturnType<typeof userClient>;
  let userId: string;
  try {
    supabase = userClient(request);
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return json({ error: "Authentication required." }, 401);
    userId = data.user.id;
  } catch {
    return json({ error: "Authentication required." }, 401);
  }

  let body: RequestBody;
  try {
    const parsed: unknown = await request.json();
    if (
      !parsed || typeof parsed !== "object" ||
      typeof (parsed as Record<string, unknown>).invitation_id !== "string" ||
      !UUID_PATTERN.test((parsed as Record<string, string>).invitation_id) ||
      typeof (parsed as Record<string, unknown>).token !== "string" ||
      (parsed as Record<string, string>).token.length < 32 ||
      (parsed as Record<string, string>).token.length > 128
    ) {
      return json({ error: "A valid invitation ID and token are required." }, 400);
    }
    body = parsed as RequestBody;
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  let invitation: InvitationRow | null;
  let invitationError: { message: string } | null;
  try {
    const result = await supabase.from("invitations")
      .select("id,organization_id,application_id,candidate_id,email,token_hash,status,message,expires_at,assessments(title,duration_minutes)")
      .eq("id", body.invitation_id).maybeSingle();
    invitation = result.data;
    invitationError = result.error;
  } catch (error) {
    console.error("Could not read invitation for email delivery:", error instanceof Error ? error.message : "Unknown database error");
    return json({ error: "Could not load this invitation." }, 500);
  }
  if (invitationError) {
    console.error("Could not read invitation for email delivery:", invitationError.message);
    return json({ error: "Could not load this invitation." }, 500);
  }
  if (!invitation) return json({ error: "Invitation not found." }, 404);
  const { data: membership, error: membershipError } = await supabase.from("organization_members")
    .select("role").eq("organization_id", invitation.organization_id).eq("profile_id", userId).maybeSingle();
  if (membershipError) {
    console.error("Could not verify invitation sender role:", membershipError.message);
    return json({ error: "Could not verify permission to send this invitation." }, 500);
  }
  if (!membership || !["owner", "admin", "recruiter"].includes(membership.role)) {
    return json({ error: "You don't have permission to send invitations." }, 403);
  }
  const providedHash = await sha256Hex(body.token);
  if (!constantTimeEqual(providedHash, invitation.token_hash)) {
    return json({ error: "Invitation token does not match." }, 403);
  }
  if (!ACTIVE_STATUSES.has(invitation.status)) {
    return json({ error: "This invitation is no longer active." }, 409);
  }
  if (new Date(invitation.expires_at).getTime() <= Date.now()) {
    return json({ error: "This invitation has expired. Ask the hiring team to extend it." }, 410);
  }

  let application: ApplicationRow | null;
  let organization: OrganizationRow | null;
  let candidate: CandidateRow | null;
  let applicationError: { message: string } | null;
  let organizationError: { message: string } | null;
  let candidateError: { message: string } | null;
  try {
    const [applicationResult, organizationResult, candidateResult] = await Promise.all([
      supabase.from("applications").select("job_id,jobs(title)")
        .eq("id", invitation.application_id).eq("organization_id", invitation.organization_id).maybeSingle(),
      supabase.from("organizations").select("name").eq("id", invitation.organization_id).maybeSingle(),
      supabase.from("candidates").select("full_name")
        .eq("id", invitation.candidate_id).eq("organization_id", invitation.organization_id).maybeSingle(),
    ]);
    application = applicationResult.data;
    organization = organizationResult.data;
    candidate = candidateResult.data;
    applicationError = applicationResult.error;
    organizationError = organizationResult.error;
    candidateError = candidateResult.error;
  } catch (error) {
    console.error("Could not load invitation email details:", error instanceof Error ? error.message : "Unknown database error");
    return json({ error: "Could not prepare this invitation email." }, 500);
  }
  if (applicationError || organizationError || candidateError) {
    console.error("Could not load invitation email details:", applicationError?.message, organizationError?.message, candidateError?.message);
    return json({ error: "Could not prepare this invitation email." }, 500);
  }
  if (!application || !organization || !invitation.assessments) {
    return json({ error: "Invitation details could not be found." }, 404);
  }

  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("EMAIL_FROM");
  const appUrl = Deno.env.get("APP_URL");
  if (!apiKey || !from || !appUrl) return json({ error: "Invitation email service is not configured." }, 500);
  let baseUrl: URL;
  try {
    baseUrl = new URL(appUrl);
    if (!["http:", "https:"].includes(baseUrl.protocol)) throw new Error("Unsupported protocol");
  } catch {
    return json({ error: "Invitation email service is not configured correctly." }, 500);
  }

  const assessment = Array.isArray(invitation.assessments) ? invitation.assessments[0] : invitation.assessments;
  if (!assessment) return json({ error: "Assessment details could not be found." }, 404);
  const job = Array.isArray(application.jobs) ? application.jobs[0] : application.jobs;
  const candidateName = candidate?.full_name || invitation.email.split("@")[0];
  const link = `${baseUrl.origin}/invite/${body.token}`;
  const expires = new Date(invitation.expires_at).toLocaleString("en", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const emailValues = {
    name: candidateName,
    company: organization.name,
    jobTitle: job?.title ?? "the role",
    assessmentTitle: assessment.title,
    minutes: assessment.duration_minutes,
    expiry: expires,
    message: invitation.message ?? "",
    link,
    email: invitation.email,
  };
  const subject = `${safeSubject(organization.name)} invited you to complete a skills assessment`;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [invitation.email],
        subject,
        html: htmlBody(emailValues),
        text: textBody(emailValues),
      }),
    });
    if (!response.ok) {
      console.error("Resend rejected an invitation email with status:", response.status);
      return json({ sent: false, error: "The email provider could not deliver this invitation." }, 502);
    }
  } catch (error) {
    console.error("Invitation email delivery failed:", error instanceof Error ? error.message : "Unknown email provider error");
    return json({ sent: false, error: "The email provider could not deliver this invitation." }, 502);
  }

  return json({ sent: true });
});
