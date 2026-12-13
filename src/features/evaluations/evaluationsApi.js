export const EVALUATION_PAGE_SIZE = 20;

const REVIEW_STATUSES = ["pending_review", "approved", "overridden"];
const OVERVIEW_FIELDS = [
  "application_id", "organization_id", "job_id", "job_title", "candidate_id", "full_name", "email",
  "stage", "stage_changed_at", "score", "review_status", "advisory_band", "evaluated_at",
  "evaluation_id", "years_experience",
].join(",");

function raise(error) {
  if (error.code === "42501") throw new Error("You don't have permission to view or change this evaluation.");
  if (error.code === "P0001") throw new Error(error.message);
  if (error.code === "23505") throw new Error("That record already exists.");
  throw error;
}

function escapedSearch(value) {
  return value.trim().replace(/[\\%_,]/g, character => `\\${character}`);
}

function overviewQuery(supabase, orgId, { jobId = "", band = "", search = "", reviewStatus = "" } = {}) {
  let query = supabase.from("v_application_overview").select(OVERVIEW_FIELDS, { count: "exact" })
    .eq("organization_id", orgId)
    .not("evaluation_id", "is", null);
  if (reviewStatus) query = query.eq("review_status", reviewStatus);
  if (jobId) query = query.eq("job_id", jobId);
  if (band) query = query.eq("advisory_band", band);
  if (search.trim()) query = query.ilike("full_name", `%${escapedSearch(search)}%`);
  return query;
}

function overviewCountQuery(supabase, orgId, reviewStatus) {
  let query = supabase.from("v_application_overview").select("application_id", { count: "exact", head: true })
    .eq("organization_id", orgId).not("evaluation_id", "is", null);
  if (reviewStatus) query = query.eq("review_status", reviewStatus);
  return query;
}

function applySort(query, sort = "score_desc") {
  if (sort === "score_asc") return query.order("score", { ascending: true, nullsFirst: false });
  if (sort === "date_asc") return query.order("evaluated_at", { ascending: true, nullsFirst: false });
  if (sort === "date_desc") return query.order("evaluated_at", { ascending: false, nullsFirst: false });
  return query.order("score", { ascending: false, nullsFirst: false });
}

async function addQueueMetrics(supabase, orgId, rows) {
  if (!rows.length) return rows;
  const evaluationIds = rows.map(row => row.evaluation_id);
  const { data: evaluations, error: evaluationError } = await supabase.from("evaluations")
    .select("id,submission_id,confidence")
    .eq("organization_id", orgId).in("id", evaluationIds);
  if (evaluationError) raise(evaluationError);
  const submissionIds = [...new Set((evaluations ?? []).map(row => row.submission_id))];
  const { data: submissions, error: submissionError } = submissionIds.length
    ? await supabase.from("submissions").select("id,submitted_at")
      .eq("organization_id", orgId).in("id", submissionIds)
    : { data: [], error: null };
  if (submissionError) raise(submissionError);
  const evaluationById = new Map((evaluations ?? []).map(row => [row.id, row]));
  const submissionById = new Map((submissions ?? []).map(row => [row.id, row]));
  return rows.map(row => {
    const evaluation = evaluationById.get(row.evaluation_id);
    return {
      ...row,
      confidence: evaluation?.confidence ?? null,
      submitted_at: submissionById.get(evaluation?.submission_id)?.submitted_at ?? null,
    };
  });
}

export async function listEvaluationQueue(
  supabase,
  orgId,
  { reviewStatus = "pending_review", jobId = "", band = "", search = "", sort = "score_desc", page = 1 } = {},
) {
  const pageNumber = Math.max(1, Number(page) || 1);
  const query = applySort(overviewQuery(supabase, orgId, { reviewStatus, jobId, band, search }), sort)
    .range((pageNumber - 1) * EVALUATION_PAGE_SIZE, pageNumber * EVALUATION_PAGE_SIZE - 1);
  const { data, error, count } = await query;
  if (error) raise(error);
  return {
    rows: await addQueueMetrics(supabase, orgId, data ?? []),
    count: count ?? 0,
  };
}

export async function listPerformanceReports(
  supabase,
  orgId,
  { jobId = "", band = "", search = "", sort = "date_desc", reviewStatus = "", page = 1 } = {},
) {
  const pageNumber = Math.max(1, Number(page) || 1);
  const query = applySort(overviewQuery(supabase, orgId, { jobId, band, search, reviewStatus }), sort)
    .range((pageNumber - 1) * EVALUATION_PAGE_SIZE, pageNumber * EVALUATION_PAGE_SIZE - 1);
  const { data, error, count } = await query;
  if (error) raise(error);
  return {
    rows: await addQueueMetrics(supabase, orgId, data ?? []),
    count: count ?? 0,
  };
}

export async function listEvaluationCounts(supabase, orgId) {
  const counts = await Promise.all([
    ...REVIEW_STATUSES.map(reviewStatus => overviewCountQuery(supabase, orgId, reviewStatus)),
    supabase.from("submissions").select("id", { count: "exact", head: true })
      .eq("organization_id", orgId).eq("status", "evaluation_failed"),
  ]);
  const failure = counts.find(result => result.error);
  if (failure) raise(failure.error);
  return {
    pending_review: counts[0].count ?? 0,
    approved: counts[1].count ?? 0,
    overridden: counts[2].count ?? 0,
    failed: counts[3].count ?? 0,
  };
}

export async function listEvaluationJobs(supabase, orgId) {
  const { data, error } = await supabase.from("jobs").select("id,title")
    .eq("organization_id", orgId).is("deleted_at", null).order("title");
  if (error) raise(error);
  return data ?? [];
}

async function loadFailedBatch(supabase, orgId, submissions) {
  if (!submissions.length) return [];
  const invitationIds = [...new Set(submissions.map(row => row.invitation_id))];
  const { data: invitations, error: invitationError } = await supabase.from("invitations")
    .select("id,application_id,assessment_id").eq("organization_id", orgId).in("id", invitationIds);
  if (invitationError) raise(invitationError);
  const applicationIds = [...new Set((invitations ?? []).map(row => row.application_id))];
  const assessmentIds = [...new Set((invitations ?? []).map(row => row.assessment_id))];
  const [overviewResult, assessmentResult] = await Promise.all([
    applicationIds.length
      ? supabase.from("v_application_overview").select(OVERVIEW_FIELDS)
        .eq("organization_id", orgId).in("application_id", applicationIds)
      : Promise.resolve({ data: [], error: null }),
    assessmentIds.length
      ? supabase.from("assessments").select("id,title").eq("organization_id", orgId).in("id", assessmentIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (overviewResult.error) raise(overviewResult.error);
  if (assessmentResult.error) raise(assessmentResult.error);
  const invitationById = new Map((invitations ?? []).map(row => [row.id, row]));
  const overviewById = new Map((overviewResult.data ?? []).map(row => [row.application_id, row]));
  const assessmentById = new Map((assessmentResult.data ?? []).map(row => [row.id, row]));
  return submissions.flatMap(submission => {
    const invitation = invitationById.get(submission.invitation_id);
    const overview = invitation && overviewById.get(invitation.application_id);
    if (!invitation || !overview) return [];
    return [{
      ...overview,
      evaluation_id: null,
      review_status: "evaluation_failed",
      submission_id: submission.id,
      submitted_at: submission.submitted_at,
      failed_at: submission.updated_at,
      assessment_title: assessmentById.get(invitation.assessment_id)?.title ?? "Assessment",
    }];
  });
}

export async function listFailedEvaluations(
  supabase,
  orgId,
  { jobId = "", search = "", page = 1 } = {},
) {
  const pageNumber = Math.max(1, Number(page) || 1);
  const { count: total, error: countError } = await supabase.from("submissions")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId).eq("status", "evaluation_failed");
  if (countError) raise(countError);
  const matching = [];
  const pageCount = Math.ceil((total ?? 0) / EVALUATION_PAGE_SIZE);
  for (let batchPage = 1; batchPage <= pageCount; batchPage += 1) {
    const { data, error } = await supabase.from("submissions")
      .select("id,organization_id,invitation_id,submitted_at,updated_at")
      .eq("organization_id", orgId).eq("status", "evaluation_failed")
      .order("updated_at", { ascending: false })
      .range((batchPage - 1) * EVALUATION_PAGE_SIZE, batchPage * EVALUATION_PAGE_SIZE - 1);
    if (error) raise(error);
    const enriched = await loadFailedBatch(supabase, orgId, data ?? []);
    matching.push(...enriched.filter(row =>
      (!jobId || row.job_id === jobId)
      && (!search.trim() || row.full_name?.toLowerCase().includes(search.trim().toLowerCase())),
    ));
  }
  const offset = (pageNumber - 1) * EVALUATION_PAGE_SIZE;
  return { rows: matching.slice(offset, offset + EVALUATION_PAGE_SIZE), count: matching.length };
}

export async function getReport(supabase, orgId, applicationId) {
  const { data: overview, error: overviewError } = await supabase.from("v_application_overview")
    .select(OVERVIEW_FIELDS).eq("organization_id", orgId).eq("application_id", applicationId).maybeSingle();
  if (overviewError) raise(overviewError);
  if (!overview?.evaluation_id) throw new Error("This application does not have a current evaluation.");

  const { data: evaluation, error: evaluationError } = await supabase.from("evaluations")
    .select("id,organization_id,submission_id,version,is_current,method,total_score,max_score,percentage,override_percentage,override_reason,final_percentage,advisory_band,confidence,summary,review_status,reviewed_by,reviewed_at,created_at")
    .eq("organization_id", orgId).eq("id", overview.evaluation_id).eq("is_current", true).maybeSingle();
  if (evaluationError) raise(evaluationError);
  if (!evaluation) throw new Error("The current evaluation could not be found.");

  const [
    { data: taskRows, error: taskError },
    { data: skillRows, error: skillError },
    { data: insights, error: insightError },
    { data: submission, error: submissionError },
    { data: stageRows, error: stageError },
    { data: notes, error: notesError },
    { data: versions, error: versionError },
  ] = await Promise.all([
    supabase.from("task_evaluations")
      .select("id,task_id,score,max_score,auto_score,ai_score,checks_passed,checks_total,feedback,details,assessment_tasks(title,position,task_type,max_points,prompt,options,language)")
      .eq("evaluation_id", evaluation.id),
    supabase.from("skill_scores").select("skill_id,score,evidence,skills(name)")
      .eq("evaluation_id", evaluation.id),
    supabase.from("evaluation_insights").select("id,kind,skill_id,body,position")
      .eq("evaluation_id", evaluation.id).order("position"),
    supabase.from("submissions")
      .select("id,organization_id,invitation_id,started_at,submitted_at,time_spent_seconds,auto_submitted,integrity,status")
      .eq("organization_id", orgId).eq("id", evaluation.submission_id).maybeSingle(),
    supabase.from("application_stage_history")
      .select("id,from_stage,to_stage,changed_by,reason,changed_at")
      .eq("application_id", applicationId).order("changed_at", { ascending: false }),
    supabase.from("application_notes")
      .select("id,author_id,body,created_at,updated_at")
      .eq("application_id", applicationId).order("created_at", { ascending: false }),
    supabase.from("evaluations")
      .select("id,version,is_current,review_status,percentage,final_percentage,created_at,reviewed_by,reviewed_at")
      .eq("organization_id", orgId).eq("submission_id", evaluation.submission_id)
      .order("version", { ascending: false }),
  ]);
  for (const error of [taskError, skillError, insightError, submissionError, stageError, notesError, versionError]) {
    if (error) raise(error);
  }
  if (!submission) throw new Error("The assessment submission could not be found.");

  const taskEvaluationIds = (taskRows ?? []).map(row => row.id);
  const { data: criterionRows, error: criterionError } = taskEvaluationIds.length
    ? await supabase.from("criterion_scores")
      .select("task_evaluation_id,criterion_id,score,rationale,task_rubric_criteria(name,max_points,position)")
      .in("task_evaluation_id", taskEvaluationIds)
    : { data: [], error: null };
  if (criterionError) raise(criterionError);

  const invitationResult = await supabase.from("invitations")
    .select("assessment_id").eq("organization_id", orgId).eq("id", submission.invitation_id).maybeSingle();
  if (invitationResult.error) raise(invitationResult.error);
  if (!invitationResult.data) throw new Error("The assessment invitation could not be found.");
  const assessmentResult = await supabase.from("assessments")
    .select("id,title,duration_minutes")
    .eq("organization_id", orgId).eq("id", invitationResult.data.assessment_id).maybeSingle();
  if (assessmentResult.error) raise(assessmentResult.error);
  if (!assessmentResult.data) throw new Error("The assessment details could not be found.");

  const [answersResult, jobSkillResult] = await Promise.all([
    supabase.from("submission_answers")
      .select("id,task_id,answer_text,answer_code,language,selected_options,repo_url,submission_files(id,storage_path,file_name,mime_type,size_bytes,uploaded_at)")
      .eq("submission_id", submission.id),
    supabase.from("job_skills").select("skill_id,target_score").eq("job_id", overview.job_id),
  ]);
  if (answersResult.error) raise(answersResult.error);
  if (jobSkillResult.error) raise(jobSkillResult.error);

  const answers = await Promise.all((answersResult.data ?? []).map(async answer => {
    const files = await Promise.all((answer.submission_files ?? []).map(async file => {
      const { data, error } = await supabase.storage.from("submission-files")
        .createSignedUrl(file.storage_path, 300);
      if (error) raise(error);
      return { ...file, signed_url: data?.signedUrl ?? null };
    }));
    return { ...answer, files };
  }));

  const authorIds = [...new Set([
    ...(stageRows ?? []).map(row => row.changed_by),
    ...(notes ?? []).map(row => row.author_id),
    evaluation.reviewed_by,
    ...(versions ?? []).map(row => row.reviewed_by),
  ].filter(Boolean))];
  const { data: profiles, error: profileError } = authorIds.length
    ? await supabase.from("profiles").select("id,full_name").in("id", authorIds)
    : { data: [], error: null };
  if (profileError) raise(profileError);

  const profileById = new Map((profiles ?? []).map(profile => [profile.id, profile.full_name]));
  const decoratedVersions = (versions ?? []).map(version => ({
    ...version,
    reviewed_by_name: profileById.get(version.reviewed_by) ?? null,
  }));
  const answerByTask = new Map(answers.map(answer => [answer.task_id, answer]));
  const criteriaByTaskEvaluation = new Map();
  for (const row of criterionRows ?? []) {
    const list = criteriaByTaskEvaluation.get(row.task_evaluation_id) ?? [];
    list.push({
      criterion_id: row.criterion_id,
      name: row.task_rubric_criteria?.name ?? "Criterion",
      score: row.score,
      max_points: row.task_rubric_criteria?.max_points ?? null,
      position: row.task_rubric_criteria?.position ?? 0,
      rationale: row.rationale,
    });
    criteriaByTaskEvaluation.set(row.task_evaluation_id, list);
  }
  const targetBySkill = new Map((jobSkillResult.data ?? []).map(row => [row.skill_id, row.target_score]));
  const tasks = (taskRows ?? []).map(row => ({
    ...row,
    task: row.assessment_tasks,
    criteria: (criteriaByTaskEvaluation.get(row.id) ?? []).sort((a, b) =>
      Number(a.position ?? 0) - Number(b.position ?? 0)),
    answer: answerByTask.get(row.task_id) ?? null,
  }));
  const skills = (skillRows ?? []).map(row => ({
    skill_id: row.skill_id,
    name: row.skills?.name ?? "Skill",
    score: row.score,
    evidence: row.evidence,
    target_score: targetBySkill.get(row.skill_id) ?? null,
  }));
  const authors = value => ({ ...value, author_name: profileById.get(value.author_id) ?? "Former team member" });
  const history = (stageRows ?? []).map(row => ({
    ...row,
    changed_by_name: profileById.get(row.changed_by) ?? "System",
  }));

  return {
    overview,
    evaluation: { ...evaluation, reviewed_by_name: profileById.get(evaluation.reviewed_by) ?? null },
    versions: decoratedVersions,
    tasks,
    skills,
    insights: insights ?? [],
    submission,
    assessment: assessmentResult.data,
    history,
    notes: (notes ?? []).map(authors),
  };
}

export async function approveEvaluation(supabase, evaluationId) {
  const { data: current, error: readError } = await supabase.from("evaluations")
    .select("id,review_status,is_current").eq("id", evaluationId).maybeSingle();
  if (readError) raise(readError);
  if (!current || !current.is_current) throw new Error("This evaluation is no longer current.");
  if (current.review_status === "approved" || current.review_status === "overridden") return { unchanged: true };
  const { data, error } = await supabase.from("evaluations").update({ review_status: "approved" })
    .eq("id", evaluationId).eq("is_current", true).eq("review_status", "pending_review")
    .select("id").maybeSingle();
  if (error) raise(error);
  if (data) return { unchanged: false };
  const { data: latest, error: latestError } = await supabase.from("evaluations")
    .select("review_status,is_current").eq("id", evaluationId).maybeSingle();
  if (latestError) raise(latestError);
  if (latest?.is_current && (latest.review_status === "approved" || latest.review_status === "overridden")) {
    return { unchanged: true };
  }
  throw new Error("This evaluation changed before it could be approved.");
}

export async function overrideEvaluation(supabase, evaluationId, percentage, reason) {
  if (String(percentage ?? "").trim() === "") throw new Error("Enter a score between 0 and 100.");
  const value = Number(percentage);
  const explanation = String(reason ?? "").trim();
  if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error("Enter a score between 0 and 100.");
  if (explanation.length < 10 || explanation.length > 2000) throw new Error("Give a reason between 10 and 2,000 characters.");
  const { data, error } = await supabase.from("evaluations")
    .update({ review_status: "overridden", override_percentage: value, override_reason: explanation })
    .eq("id", evaluationId).eq("is_current", true).select("id").maybeSingle();
  if (error) raise(error);
  if (!data) throw new Error("This evaluation is no longer current.");
}

export async function updateSummary(supabase, evaluationId, summary) {
  const { data, error } = await supabase.from("evaluations").update({ summary: summary.trim() })
    .eq("id", evaluationId).eq("is_current", true).select("id").maybeSingle();
  if (error) raise(error);
  if (!data) throw new Error("This evaluation is no longer current.");
}

export async function addNote(supabase, applicationId, authorId, body) {
  const text = body.trim();
  if (!text || text.length > 5000) throw new Error("Notes must contain between 1 and 5,000 characters.");
  const { data, error } = await supabase.from("application_notes")
    .insert({ application_id: applicationId, author_id: authorId, body: text })
    .select("id,author_id,body,created_at,updated_at").single();
  if (error) raise(error);
  return data;
}

export async function setStage(supabase, applicationId, stage, note = "") {
  const { error } = await supabase.rpc("set_application_stage", {
    p_application: applicationId,
    p_stage: stage,
    p_note: note.trim() || null,
  });
  if (error) raise(error);
}

export async function rerunEvaluation(supabase, submissionId) {
  const { data, error } = await supabase.functions.invoke("evaluate-submission", {
    body: { submission_id: submissionId, force: true },
  });
  if (error) raise(error);
  return data;
}

export async function listReportsForExport(
  supabase,
  orgId,
  { jobId = "", band = "", search = "", sort = "date_desc", reviewStatus = "" } = {},
) {
  const filters = { jobId, band, search, reviewStatus };
  const query = applySort(overviewQuery(supabase, orgId, filters), sort);
  const firstPage = await query.range(0, EVALUATION_PAGE_SIZE - 1);
  if (firstPage.error) raise(firstPage.error);
  const rows = [...(firstPage.data ?? [])];
  const count = firstPage.count ?? 0;
  for (let offset = EVALUATION_PAGE_SIZE; offset < count; offset += EVALUATION_PAGE_SIZE) {
    const { data, error } = await applySort(
      overviewQuery(supabase, orgId, filters),
      sort,
    ).range(offset, offset + EVALUATION_PAGE_SIZE - 1);
    if (error) raise(error);
    rows.push(...(data ?? []));
  }
  return rows;
}
