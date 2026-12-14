export const JOB_PAGE_SIZE = 20;

const JOB_SELECT = [
  "id", "organization_id", "title", "department", "employment_type", "experience_level", "work_mode",
  "location", "description", "openings", "status", "published_at", "closes_at", "created_at", "updated_at",
  "applications(count)", "assessments(id,status)", "job_skills(skill_id,importance,target_score,is_required,skills(name))",
].join(",");

function raise(error) {
  if (error.code === "23505") throw new Error("That record already exists.");
  if (error.code === "42501") throw new Error("You don't have permission to make this change.");
  throw error;
}

function scopedJobsQuery(supabase, orgId) {
  return supabase.from("jobs").select("id", { count: "exact", head: true })
    .eq("organization_id", orgId).is("deleted_at", null);
}

export async function listJobs(supabase, orgId, { status, search = "", page = 1 } = {}) {
  let query = supabase.from("jobs").select(JOB_SELECT, { count: "exact" })
    .eq("organization_id", orgId).is("deleted_at", null)
    .order("created_at", { ascending: false })
    .range((page - 1) * JOB_PAGE_SIZE, page * JOB_PAGE_SIZE - 1);
  if (status) query = query.eq("status", status);
  if (search.trim()) query = query.ilike("title", `%${search.trim()}%`);
  const { data, error, count } = await query;
  if (error) raise(error);
  return { jobs: data, count: count ?? 0 };
}

export async function listJobCounts(supabase, orgId) {
  const statuses = ["draft", "open", "paused", "closed"];
  const results = await Promise.all([
    scopedJobsQuery(supabase, orgId),
    ...statuses.map(status => scopedJobsQuery(supabase, orgId).eq("status", status)),
  ]);
  const failed = results.find(result => result.error);
  if (failed) raise(failed.error);
  return Object.fromEntries(["all", ...statuses].map((status, index) => [status, results[index].count ?? 0]));
}

export async function getJob(supabase, jobId) {
  const { data, error } = await supabase.from("jobs")
    .select("id,organization_id,title,department,employment_type,experience_level,work_mode,location,description,openings,status,published_at,closes_at,created_at,updated_at,job_skills(job_id,skill_id,importance,target_score,is_required,skills(id,name,category))")
    .eq("id", jobId).is("deleted_at", null).maybeSingle();
  if (error) raise(error);
  return data;
}

export async function listSkills(supabase, orgId) {
  const { data, error } = await supabase.from("skills")
    .select("id,organization_id,name,slug,category")
    .or(`organization_id.is.null,organization_id.eq.${orgId}`)
    .eq("is_active", true).order("name");
  if (error) raise(error);
  return data;
}

export async function createSkill(supabase, orgId, { name, category }) {
  const trimmedName = name.trim();
  const slug = trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) throw new Error("Skill name must include at least one letter or number.");
  const { data, error } = await supabase.from("skills")
    .insert({ organization_id: orgId, name: trimmedName, slug, category })
    .select("id,organization_id,name,slug,category").single();
  if (!error) return data;
  if (error.code === "23505") {
    const { data: existing, error: lookupError } = await supabase.from("skills")
      .select("id,organization_id,name,slug,category")
      .eq("organization_id", orgId).eq("slug", slug).maybeSingle();
    if (lookupError) raise(lookupError);
    if (existing) return existing;
  }
  raise(error);
}

async function syncJobSkills(supabase, jobId, skillRows) {
  const selectedIds = skillRows.map(row => row.skill_id);
  const { data: currentRows, error: readError } = await supabase.from("job_skills")
    .select("skill_id").eq("job_id", jobId);
  if (readError) raise(readError);
  const selected = new Set(selectedIds);
  const removedIds = currentRows.map(row => row.skill_id).filter(id => !selected.has(id));
  if (removedIds.length) {
    const { error } = await supabase.from("job_skills").delete()
      .eq("job_id", jobId).in("skill_id", removedIds);
    if (error) raise(error);
  }
  if (skillRows.length) {
    const rows = skillRows.map(({ skill_id, importance, target_score, is_required }) => ({
      job_id: jobId, skill_id, importance, target_score, is_required,
    }));
    const { error } = await supabase.from("job_skills")
      .upsert(rows, { onConflict: "job_id,skill_id" });
    if (error) raise(error);
  }
}

export async function saveJob(supabase, orgId, values, skillRows) {
  if (values.status === "open" && skillRows.length === 0) {
    throw new Error("Add at least one skill before publishing this job.");
  }
  const { id, ...jobValues } = values;
  let jobId = id;
  if (jobId) {
    const { data, error } = await supabase.from("jobs")
      .update(jobValues).eq("id", jobId).eq("organization_id", orgId)
      .is("deleted_at", null).select("id").single();
    if (error) raise(error);
    jobId = data.id;
  } else {
    const { data, error } = await supabase.from("jobs")
      .insert({ ...jobValues, organization_id: orgId }).select("id").single();
    if (error) raise(error);
    jobId = data.id;
  }
  try {
    await syncJobSkills(supabase, jobId, skillRows);
  } catch (error) {
    const failure = new Error(`The job was saved, but its skills could not be saved: ${error.message}`);
    failure.jobId = jobId;
    throw failure;
  }
  return { id: jobId };
}

export async function setJobStatus(supabase, orgId, jobId, status) {
  if (status === "open") {
    const { count, error: skillError } = await supabase.from("job_skills")
      .select("skill_id", { count: "exact", head: true }).eq("job_id", jobId);
    if (skillError) raise(skillError);
    if (!count) throw new Error("Add at least one skill before publishing this job.");
  }
  const { data, error } = await supabase.from("jobs").update({ status })
    .eq("id", jobId).eq("organization_id", orgId).is("deleted_at", null)
    .select("id,status").single();
  if (error) raise(error);
  return data;
}

export async function softDeleteJob(supabase, orgId, jobId) {
  const { error } = await supabase.from("jobs").update({ deleted_at: new Date().toISOString() })
    .eq("id", jobId).eq("organization_id", orgId).is("deleted_at", null).select("id").single();
  if (error) raise(error);
}

export async function getJobAssessments(supabase, jobId) {
  const { data, error } = await supabase.from("assessments")
    .select("id,title,status,created_at").eq("job_id", jobId)
    .is("deleted_at", null).order("created_at", { ascending: false });
  if (error) raise(error);
  return data;
}

export async function getJobPipeline(supabase, jobId) {
  const [funnel, applications] = await Promise.all([
    supabase.from("v_pipeline_funnel").select("stage,applications").eq("job_id", jobId),
    supabase.from("v_application_overview")
      .select("application_id,full_name,email,stage,stage_changed_at")
      .eq("job_id", jobId).order("stage_changed_at", { ascending: false }),
  ]);
  if (funnel.error) raise(funnel.error);
  if (applications.error) raise(applications.error);
  return { stages: funnel.data, applications: applications.data };
}
