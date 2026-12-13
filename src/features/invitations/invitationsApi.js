import { FunctionsHttpError } from "@supabase/supabase-js";
import { createCandidate } from "../candidates/candidatesApi";
import { generateToken, sha256Hex } from "./tokens";

export const INVITATION_PAGE_SIZE = 20;
export const INVITATION_STATUSES = ["pending", "opened", "started", "completed", "expired", "revoked"];
const ACTIVE_STATUSES = ["pending", "opened", "started"];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requireUuid(value, label) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new Error(`${label} is missing or invalid.`);
  }
}

function raise(error) {
  if (error.code === "23505") throw new Error("Already has an active invitation.");
  if (error.code === "42501") throw new Error("You don't have permission to make this change.");
  if (error.code === "P0001") throw new Error(error.message);
  throw error;
}

async function functionFailure(error) {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      if (typeof body.error === "string" && body.error.trim()) return body.error;
    } catch {
      // Fall through to the SDK error.
    }
  }
  return error.message || "Invitation email could not be sent.";
}

async function sendInvitation(supabase, invitationId, token) {
  const { data, error } = await supabase.functions.invoke("send-invitation", {
    body: { invitation_id: invitationId, token },
  });
  if (error) return { emailSent: false, error: await functionFailure(error) };
  if (data?.sent !== true) {
    return { emailSent: false, error: data?.error || "Invitation email could not be sent." };
  }
  return { emailSent: true };
}

async function ensureCandidate(supabase, orgId, selection) {
  if (selection?.candidateId) {
    requireUuid(selection.candidateId, "Candidate ID");
    const { data, error } = await supabase.from("candidates")
      .select("id,organization_id,email,full_name")
      .eq("id", selection.candidateId).eq("organization_id", orgId).is("anonymized_at", null).maybeSingle();
    if (error) raise(error);
    if (!data) throw new Error("This candidate could not be found in your organization.");
    return data;
  }
  if (!selection?.new) throw new Error("Choose a candidate to invite.");
  const name = String(selection.new.name ?? "").trim();
  const email = String(selection.new.email ?? "").trim().toLowerCase();
  if (!name) throw new Error("Enter the candidate's name.");
  if (!EMAIL_PATTERN.test(email)) throw new Error("Enter a valid email address.");
  const { candidate } = await createCandidate(supabase, orgId, { full_name: name, email }, { source: "invitation" });
  return candidate;
}

async function ensureApplication(supabase, orgId, jobId, candidateId) {
  const { data: existing, error: lookupError } = await supabase.from("applications")
    .select("id").eq("organization_id", orgId).eq("job_id", jobId)
    .eq("candidate_id", candidateId).maybeSingle();
  if (lookupError) raise(lookupError);
  if (existing) return existing.id;
  const { data, error } = await supabase.from("applications").insert({
    organization_id: orgId,
    job_id: jobId,
    candidate_id: candidateId,
  }).select("id").single();
  if (!error) return data.id;
  if (error.code !== "23505") raise(error);
  const { data: raced, error: racedError } = await supabase.from("applications")
    .select("id").eq("organization_id", orgId).eq("job_id", jobId)
    .eq("candidate_id", candidateId).maybeSingle();
  if (racedError) raise(racedError);
  if (!raced) raise(error);
  return raced.id;
}

function invitationLink(token) {
  return `${window.location.origin}/invite/${token}`;
}

export async function listOpenJobs(supabase, orgId) {
  requireUuid(orgId, "Organization ID");
  const { data, error } = await supabase.from("jobs")
    .select("id,title,organization_id").eq("organization_id", orgId)
    .eq("status", "open").is("deleted_at", null).order("title");
  if (error) raise(error);
  return data;
}

export async function getInviteExpiryDefault(supabase, orgId) {
  requireUuid(orgId, "Organization ID");
  const { data, error } = await supabase.from("organizations").select("settings").eq("id", orgId).maybeSingle();
  if (error) raise(error);
  const configured = Number(data?.settings?.invite_expiry_days);
  return [3, 7, 14, 30].includes(configured) ? configured : 14;
}

export async function listPublishedAssessmentsForJob(supabase, orgId, jobId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(jobId, "Job ID");
  const { data, error } = await supabase.from("assessments")
    .select("id,title,duration_minutes,job_id,organization_id")
    .eq("organization_id", orgId).eq("job_id", jobId).eq("status", "published")
    .is("deleted_at", null).order("title");
  if (error) raise(error);
  return data;
}

export async function listInvitations(supabase, orgId, { status = "", page = 1 } = {}) {
  requireUuid(orgId, "Organization ID");
  const now = new Date().toISOString();
  const pageNumber = Math.max(1, Number(page) || 1);
  let query = supabase.from("invitations").select(
    "id,organization_id,application_id,assessment_id,candidate_id,email,status,sent_at,expires_at,reminder_count,last_reminder_at,created_at,assessments(title)",
    { count: "exact" },
  ).eq("organization_id", orgId).order("sent_at", { ascending: false })
    .range((pageNumber - 1) * INVITATION_PAGE_SIZE, pageNumber * INVITATION_PAGE_SIZE - 1);
  if (status === "expired") {
    query = query.or(`status.eq.expired,and(status.in.(pending,opened,started),expires_at.lt.${now})`);
  } else if (ACTIVE_STATUSES.includes(status)) {
    query = query.eq("status", status).gt("expires_at", now);
  } else if (status === "completed" || status === "revoked") {
    query = query.eq("status", status);
  }
  const { data: rows, error, count } = await query;
  if (error) raise(error);

  const applicationIds = [...new Set(rows.map(row => row.application_id))];
  const candidateIds = [...new Set(rows.map(row => row.candidate_id))];
  const [applicationsResult, candidatesResult] = await Promise.all([
    applicationIds.length
      ? supabase.from("applications").select("id,job_id,jobs(title)").in("id", applicationIds)
      : Promise.resolve({ data: [], error: null }),
    candidateIds.length
      ? supabase.from("candidates").select("id,full_name,email").in("id", candidateIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (applicationsResult.error) raise(applicationsResult.error);
  if (candidatesResult.error) raise(candidatesResult.error);
  const applications = new Map(applicationsResult.data.map(row => [row.id, row]));
  const candidates = new Map(candidatesResult.data.map(row => [row.id, row]));
  const invitations = rows.map(row => {
    const expired = ACTIVE_STATUSES.includes(row.status) && new Date(row.expires_at) < new Date(now);
    const application = applications.get(row.application_id);
    return {
      ...row,
      display_status: expired ? "expired" : row.status,
      candidate_name: candidates.get(row.candidate_id)?.full_name ?? "Candidate",
      job_title: application?.jobs?.title ?? "Job",
      assessment_title: row.assessments?.title ?? "Assessment",
    };
  });

  const countForStatus = async value => {
    const result = await supabase.from("invitations").select("id", { count: "exact", head: true })
      .eq("organization_id", orgId).eq("status", value);
    if (result.error) raise(result.error);
    return result.count ?? 0;
  };
  const [allCountResult, pendingCount, openedCount, startedCount, completedCount, revokedCount,
    storedExpiredCount, overdueCount] = await Promise.all([
    supabase.from("invitations").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
    ...ACTIVE_STATUSES.map(value => supabase.from("invitations")
      .select("id", { count: "exact", head: true }).eq("organization_id", orgId)
      .eq("status", value).gt("expires_at", now)),
    countForStatus("completed"),
    countForStatus("revoked"),
    countForStatus("expired"),
    supabase.from("invitations").select("id", { count: "exact", head: true })
      .eq("organization_id", orgId).in("status", ACTIVE_STATUSES).lt("expires_at", now),
  ]);
  for (const result of [allCountResult, pendingCount, openedCount, startedCount, overdueCount]) {
    if (result.error) raise(result.error);
  }
  return {
    invitations,
    count: count ?? 0,
    counts: {
      all: allCountResult.count ?? 0,
      pending: pendingCount.count ?? 0,
      opened: openedCount.count ?? 0,
      started: startedCount.count ?? 0,
      completed: completedCount,
      expired: storedExpiredCount + (overdueCount.count ?? 0),
      revoked: revokedCount,
    },
  };
}

export async function inviteCandidates(supabase, {
  orgId, jobId, assessmentId, candidates, message = "", expiresInDays = 14,
}) {
  requireUuid(orgId, "Organization ID");
  requireUuid(jobId, "Job ID");
  requireUuid(assessmentId, "Assessment ID");
  if (!Array.isArray(candidates) || candidates.length === 0) throw new Error("Choose at least one candidate.");
  if (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 90) {
    throw new Error("Invitation expiry must be between 1 and 90 days.");
  }
  const results = [];
  for (const selection of candidates) {
    let email = selection?.new?.email?.trim().toLowerCase() ?? "";
    try {
      const candidate = await ensureCandidate(supabase, orgId, selection);
      email = candidate.email;
      const applicationId = await ensureApplication(supabase, orgId, jobId, candidate.id);
      const token = generateToken();
      const tokenHash = await sha256Hex(token);
      const expiresAt = new Date(Date.now() + expiresInDays * 86400000).toISOString();
      const { data: invitation, error } = await supabase.from("invitations").insert({
        organization_id: orgId,
        application_id: applicationId,
        assessment_id: assessmentId,
        candidate_id: candidate.id,
        email,
        token_hash: tokenHash,
        message: String(message).trim() || null,
        expires_at: expiresAt,
      }).select("id").single();
      if (error) raise(error);
      const delivery = await sendInvitation(supabase, invitation.id, token);
      results.push({
        ok: true,
        inviteId: invitation.id,
        email,
        emailSent: delivery.emailSent,
        link: invitationLink(token),
        ...(delivery.error ? { error: delivery.error } : {}),
      });
    } catch (error) {
      results.push({
        ok: false,
        inviteId: null,
        email,
        emailSent: false,
        error: error.message || "Could not invite this candidate.",
      });
    }
  }
  return results;
}

export async function resendInvitation(supabase, orgId, invitationId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(invitationId, "Invitation ID");
  const { data: current, error: readError } = await supabase.from("invitations")
    .select("id,email,status,expires_at,reminder_count")
    .eq("id", invitationId).eq("organization_id", orgId).maybeSingle();
  if (readError) raise(readError);
  if (!current || !ACTIVE_STATUSES.includes(current.status)) throw new Error("This invitation is no longer active.");
  if (new Date(current.expires_at) <= new Date()) throw new Error("Extend the expiry before resending this expired invitation.");
  const token = generateToken();
  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const { data: updated, error } = await supabase.from("invitations").update({
    token_hash: tokenHash,
    reminder_count: current.reminder_count + 1,
    last_reminder_at: now,
  }).eq("id", invitationId).eq("organization_id", orgId)
    .in("status", ACTIVE_STATUSES).gt("expires_at", now).select("id").maybeSingle();
  if (error) raise(error);
  if (!updated) throw new Error("This invitation is no longer active.");
  const delivery = await sendInvitation(supabase, invitationId, token);
  return {
    inviteId: invitationId,
    email: current.email,
    emailSent: delivery.emailSent,
    link: invitationLink(token),
    ...(delivery.error ? { error: delivery.error } : {}),
  };
}

export async function extendInvitation(supabase, orgId, invitationId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(invitationId, "Invitation ID");
  const { data: current, error: readError } = await supabase.from("invitations")
    .select("id,status,expires_at").eq("id", invitationId)
    .eq("organization_id", orgId).maybeSingle();
  if (readError) raise(readError);
  if (!current || (!ACTIVE_STATUSES.includes(current.status) && current.status !== "expired")) {
    throw new Error("Only pending or expired invitations can be extended.");
  }
  const base = Math.max(Date.now(), new Date(current.expires_at).getTime());
  const expiresAt = new Date(base + 7 * 86400000).toISOString();
  const { data, error } = await supabase.from("invitations").update({
    expires_at: expiresAt,
    ...(current.status === "expired" ? { status: "pending" } : {}),
  })
    .eq("id", invitationId).eq("organization_id", orgId).in("status", [...ACTIVE_STATUSES, "expired"])
    .select("id,expires_at").maybeSingle();
  if (error) raise(error);
  if (!data) throw new Error("This invitation is no longer active.");
  return data;
}

export async function revokeInvitation(supabase, orgId, invitationId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(invitationId, "Invitation ID");
  const { data, error } = await supabase.from("invitations").update({
    status: "revoked",
    revoked_at: new Date().toISOString(),
  }).eq("id", invitationId).eq("organization_id", orgId)
    .in("status", [...ACTIVE_STATUSES, "expired"]).select("id").maybeSingle();
  if (error) raise(error);
  if (!data) throw new Error("This invitation is no longer active.");
}
