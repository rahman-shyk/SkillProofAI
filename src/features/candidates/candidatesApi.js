export const CANDIDATE_PAGE_SIZE = 20;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireUuid(value, label) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new Error(`${label} is missing or invalid.`);
  }
}

function raise(error) {
  if (error.code === "23505") throw new Error("A candidate with this email already exists.");
  if (error.code === "42501") throw new Error("You don't have permission to make this change.");
  if (error.code === "P0001") throw new Error(error.message);
  throw error;
}

function escapeOrValue(value) {
  return value.replace(/[\\,()"]/g, character => `\\${character}`);
}

function normalizeEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) throw new Error("Enter a valid email address.");
  return email;
}

function normalizeCandidate(values) {
  const fullName = String(values.full_name ?? "").trim();
  if (!fullName) throw new Error("Enter the candidate's full name.");
  const email = normalizeEmail(values.email);
  const experience = values.years_experience === "" || values.years_experience == null
    ? null
    : Number(values.years_experience);
  if (experience !== null && (!Number.isFinite(experience) || experience < 0 || experience > 60)) {
    throw new Error("Years of experience must be between 0 and 60.");
  }
  for (const field of ["github_url", "portfolio_url"]) {
    if (!values[field]) continue;
    try {
      const url = new URL(values[field]);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error();
    } catch {
      throw new Error(`${field === "github_url" ? "GitHub" : "Portfolio"} URL must be a valid web address.`);
    }
  }
  return {
    full_name: fullName,
    email,
    phone: String(values.phone ?? "").trim() || null,
    location: String(values.location ?? "").trim() || null,
    years_experience: experience,
    github_url: String(values.github_url ?? "").trim() || null,
    portfolio_url: String(values.portfolio_url ?? "").trim() || null,
  };
}

export async function listCandidates(supabase, orgId, { search = "", page = 1 } = {}) {
  requireUuid(orgId, "Organization ID");
  const pageNumber = Math.max(1, Number(page) || 1);
  let query = supabase.from("candidates").select(
    "id,organization_id,profile_id,email,full_name,phone,location,years_experience,github_url,portfolio_url,created_at,updated_at,applications(count)",
    { count: "exact" },
  ).eq("organization_id", orgId).is("anonymized_at", null)
    .order("created_at", { ascending: false })
    .range((pageNumber - 1) * CANDIDATE_PAGE_SIZE, pageNumber * CANDIDATE_PAGE_SIZE - 1);
  const term = String(search ?? "").trim();
  if (term) {
    const safeTerm = escapeOrValue(term);
    query = query.or(`full_name.ilike.%${safeTerm}%,email.ilike.%${safeTerm}%`);
  }
  const { data, error, count } = await query;
  if (error) raise(error);
  const candidateIds = data.map(candidate => candidate.id);
  let activityRows = [];
  if (candidateIds.length) {
    const result = await supabase.from("v_application_overview")
      .select("candidate_id,score,stage_changed_at")
      .eq("organization_id", orgId).in("candidate_id", candidateIds);
    if (result.error) raise(result.error);
    activityRows = result.data;
  }
  const summaries = new Map(candidateIds.map(id => [id, { bestScore: null, lastActivity: null }]));
  for (const row of activityRows) {
    const summary = summaries.get(row.candidate_id);
    if (!summary) continue;
    if (row.score != null) {
      const score = Number(row.score);
      summary.bestScore = summary.bestScore == null ? score : Math.max(summary.bestScore, score);
    }
    if (row.stage_changed_at && (!summary.lastActivity || row.stage_changed_at > summary.lastActivity)) {
      summary.lastActivity = row.stage_changed_at;
    }
  }
  return {
    candidates: data.map(candidate => ({
      ...candidate,
      application_count: candidate.applications?.[0]?.count ?? 0,
      best_score: summaries.get(candidate.id)?.bestScore ?? null,
      last_activity: summaries.get(candidate.id)?.lastActivity ?? candidate.updated_at,
    })),
    count: count ?? 0,
  };
}

export async function searchCandidates(supabase, orgId, search) {
  requireUuid(orgId, "Organization ID");
  const term = String(search ?? "").trim();
  let query = supabase.from("candidates").select("id,full_name,email")
    .eq("organization_id", orgId).is("anonymized_at", null)
    .order("full_name").limit(20);
  if (term) {
    const safeTerm = escapeOrValue(term);
    query = query.or(`full_name.ilike.%${safeTerm}%,email.ilike.%${safeTerm}%`);
  }
  const { data, error } = await query;
  if (error) raise(error);
  return data;
}

export async function getCandidate(supabase, orgId, candidateId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(candidateId, "Candidate ID");
  const { data, error } = await supabase.from("candidates")
    .select("id,organization_id,profile_id,email,full_name,phone,location,headline,years_experience,github_url,portfolio_url,source,created_at,updated_at,anonymized_at")
    .eq("id", candidateId).eq("organization_id", orgId).is("anonymized_at", null).maybeSingle();
  if (error) raise(error);
  return data;
}

export async function getCandidateByEmail(supabase, orgId, emailValue) {
  requireUuid(orgId, "Organization ID");
  const email = normalizeEmail(emailValue);
  const { data, error } = await supabase.from("candidates")
    .select("id,organization_id,email,full_name,phone,location,years_experience,github_url,portfolio_url")
    .eq("organization_id", orgId).eq("email", email).is("anonymized_at", null).maybeSingle();
  if (error) raise(error);
  return data;
}

export async function listExistingCandidateEmails(supabase, orgId, emails) {
  requireUuid(orgId, "Organization ID");
  const found = new Set();
  for (let offset = 0; offset < emails.length; offset += 100) {
    const batch = emails.slice(offset, offset + 100);
    if (!batch.length) continue;
    const { data, error } = await supabase.from("candidates").select("email")
      .eq("organization_id", orgId).in("email", batch);
    if (error) raise(error);
    data.forEach(row => found.add(row.email));
  }
  return found;
}

export async function createCandidate(supabase, orgId, values, { source = "manual" } = {}) {
  requireUuid(orgId, "Organization ID");
  const candidate = normalizeCandidate(values);
  const { data, error } = await supabase.from("candidates")
    .insert({ ...candidate, organization_id: orgId, source })
    .select("id,organization_id,email,full_name,phone,location,years_experience,github_url,portfolio_url,created_at,updated_at")
    .single();
  if (!error) return { candidate: data, created: true };
  if (error.code !== "23505") raise(error);
  const existing = await getCandidateByEmail(supabase, orgId, candidate.email);
  if (!existing) raise(error);
  return { candidate: existing, created: false };
}

export async function updateCandidate(supabase, orgId, candidateId, values) {
  requireUuid(orgId, "Organization ID");
  requireUuid(candidateId, "Candidate ID");
  const normalized = normalizeCandidate(values);
  const { data, error } = await supabase.from("candidates").update(normalized)
    .eq("id", candidateId).eq("organization_id", orgId).is("anonymized_at", null)
    .select("id,organization_id,email,full_name,phone,location,years_experience,github_url,portfolio_url,updated_at")
    .single();
  if (error) raise(error);
  return data;
}

export async function importCandidates(supabase, orgId, rows) {
  requireUuid(orgId, "Organization ID");
  const candidates = rows.map(normalizeCandidate);
  let inserted = 0;
  let skipped = 0;
  for (let offset = 0; offset < candidates.length; offset += 100) {
    const chunk = candidates.slice(offset, offset + 100);
    const { data: existingRows, error: existingError } = await supabase.from("candidates")
      .select("email").eq("organization_id", orgId).in("email", chunk.map(row => row.email));
    if (existingError) raise(existingError);
    const existing = new Set(existingRows.map(row => row.email));
    const freshRows = chunk.filter(row => !existing.has(row.email));
    skipped += chunk.length - freshRows.length;
    if (!freshRows.length) continue;
    const { data, error } = await supabase.from("candidates")
      .upsert(freshRows.map(row => ({ ...row, organization_id: orgId, source: "import" })), {
        onConflict: "organization_id,email",
        ignoreDuplicates: true,
      }).select("id");
    if (error) raise(error);
    inserted += data.length;
    skipped += freshRows.length - data.length;
  }
  return { inserted, skipped };
}

export async function listCandidateApplications(supabase, orgId, candidateId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(candidateId, "Candidate ID");
  const { data, error } = await supabase.from("applications")
    .select("id,organization_id,job_id,candidate_id,stage,stage_changed_at,created_at,jobs(title)")
    .eq("organization_id", orgId).eq("candidate_id", candidateId)
    .order("stage_changed_at", { ascending: false });
  if (error) raise(error);
  if (!data.length) return [];
  const { data: overview, error: overviewError } = await supabase.from("v_application_overview")
    .select("application_id,score,review_status,advisory_band,evaluated_at")
    .eq("organization_id", orgId).in("application_id", data.map(application => application.id));
  if (overviewError) raise(overviewError);
  const byApplication = new Map(overview.map(row => [row.application_id, row]));
  return data.map(application => ({
    ...application,
    overview: byApplication.get(application.id) ?? null,
  }));
}

export async function listNotes(supabase, applicationId) {
  requireUuid(applicationId, "Application ID");
  const { data, error } = await supabase.from("application_notes")
    .select("id,application_id,author_id,body,created_at,profiles(full_name)")
    .eq("application_id", applicationId).order("created_at", { ascending: false });
  if (error) raise(error);
  return data;
}

export async function addNote(supabase, applicationId, authorId, bodyValue) {
  requireUuid(applicationId, "Application ID");
  requireUuid(authorId, "Author ID");
  const body = String(bodyValue ?? "").trim();
  if (!body || body.length > 5000) throw new Error("Notes must be between 1 and 5,000 characters.");
  const { data, error } = await supabase.from("application_notes")
    .insert({ application_id: applicationId, author_id: authorId, body })
    .select("id,application_id,author_id,body,created_at,profiles(full_name)").single();
  if (error) raise(error);
  return data;
}

export async function listStageHistory(supabase, applicationIds) {
  if (!applicationIds.length) return [];
  applicationIds.forEach(id => requireUuid(id, "Application ID"));
  const { data, error } = await supabase.from("application_stage_history")
    .select("id,application_id,from_stage,to_stage,changed_by,reason,changed_at")
    .in("application_id", applicationIds).order("changed_at", { ascending: false });
  if (error) raise(error);
  return data;
}

export async function listCandidateInvitations(supabase, orgId, candidateId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(candidateId, "Candidate ID");
  const { data: invitations, error } = await supabase.from("invitations")
    .select("id,organization_id,application_id,assessment_id,candidate_id,email,status,sent_at,expires_at,reminder_count,last_reminder_at,assessments(title)")
    .eq("organization_id", orgId).eq("candidate_id", candidateId)
    .order("created_at", { ascending: false });
  if (error) raise(error);
  if (!invitations.length) return [];
  const applicationIds = [...new Set(invitations.map(invitation => invitation.application_id))];
  const { data: applications, error: applicationError } = await supabase.from("applications")
    .select("id,job_id,jobs(title)").in("id", applicationIds);
  if (applicationError) raise(applicationError);
  const jobsByApplication = new Map(applications.map(application => [application.id, application.jobs?.title ?? "Job"]));
  return invitations.map(invitation => ({
    ...invitation,
    assessment_title: invitation.assessments?.title ?? "Assessment",
    job_title: jobsByApplication.get(invitation.application_id) ?? "Job",
  }));
}

export async function anonymizeCandidate(supabase, candidateId) {
  requireUuid(candidateId, "Candidate ID");
  const { error } = await supabase.rpc("anonymize_candidate", { p_candidate: candidateId });
  if (error) raise(error);
}
