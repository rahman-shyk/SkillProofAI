const QUERY_PAGE_SIZE = 1000;
const FILTER_ID_BATCH_SIZE = 500;
const VALID_DAY_RANGES = new Set([30, 90, 365]);

function raise(error) {
  if (error.code === "42501") throw new Error("You don't have permission to view these analytics.");
  if (error.code === "P0001") throw new Error(error.message);
  throw error;
}

async function allRows(query) {
  const rows = [];
  for (let start = 0; ; start += QUERY_PAGE_SIZE) {
    const { data, error } = await query.range(start, start + QUERY_PAGE_SIZE - 1);
    if (error) raise(error);
    rows.push(...(data ?? []));
    if (!data || data.length < QUERY_PAGE_SIZE) return rows;
  }
}

function withJob(query, jobId) {
  return jobId ? query.eq("job_id", jobId) : query;
}

function batches(values, size) {
  const result = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}

export async function listAnalyticsJobs(supabase, orgId) {
  const { data, error } = await supabase.from("jobs")
    .select("id,title").eq("organization_id", orgId)
    .is("deleted_at", null).order("title");
  if (error) raise(error);
  return data ?? [];
}

function sum(rows, column) {
  return rows.reduce((total, row) => total + (Number(row[column]) || 0), 0);
}

export async function getOverview(supabase, orgId, { jobId = "", days = 90 } = {}) {
  const dayRange = VALID_DAY_RANGES.has(Number(days)) ? Number(days) : 90;
  const fromDate = new Date(Date.now() - dayRange * 24 * 60 * 60 * 1000).toISOString();

  const scoreDistributionQuery = withJob(
    supabase.from("v_score_distribution")
      .select("organization_id,job_id,bucket_start,candidates")
      .eq("organization_id", orgId)
      .order("bucket_start", { ascending: true }),
    jobId,
  );
  const assessmentQuery = withJob(
    supabase.from("v_assessment_funnel")
      .select("organization_id,assessment_id,job_id,title,invited,opened,started,completed,avg_time_spent_seconds,time_samples")
      .eq("organization_id", orgId)
      .order("title"),
    jobId,
  );
  let applicationDateQuery = supabase.from("applications")
    .select("id").eq("organization_id", orgId).gte("created_at", fromDate).order("id");
  applicationDateQuery = withJob(applicationDateQuery, jobId);

  const [
    { data: kpiRows, error: kpiError },
    jobPerformance,
    scoreDistribution,
    assessmentFunnel,
    recentApplications,
    { count: currentEvaluationCount, error: evaluationCountError },
  ] = await Promise.all([
    supabase.rpc("dashboard_kpis", { p_org: orgId }),
    allRows(supabase.from("v_job_performance")
      .select("organization_id,job_id,title,status,applications,invited,started,submitted,evaluated,shortlisted,hired,avg_score,score_samples")
      .eq("organization_id", orgId).order("applications", { ascending: false })),
    allRows(scoreDistributionQuery),
    allRows(assessmentQuery),
    allRows(applicationDateQuery),
    supabase.from("evaluations").select("id", { count: "exact", head: true })
      .eq("organization_id", orgId).eq("is_current", true),
  ]);
  if (kpiError) raise(kpiError);
  if (evaluationCountError) raise(evaluationCountError);

  const applicationIds = (recentApplications ?? []).map(row => row.id);
  const timeToStage = (await Promise.all(batches(applicationIds, FILTER_ID_BATCH_SIZE).map(ids =>
    allRows(withJob(
      supabase.from("v_time_to_stage")
        .select("organization_id,job_id,application_id,days_to_evaluated,days_to_decision")
        .eq("organization_id", orgId).in("application_id", ids)
        .order("application_id"),
      jobId,
    )),
  ))).flat();
  const visibleJobs = jobId
    ? jobPerformance.filter(row => row.job_id === jobId)
    : jobPerformance;
  const visibleAssessments = assessmentFunnel;
  const invited = sum(visibleAssessments, "invited");
  const completed = sum(visibleAssessments, "completed");
  const evaluated = sum(visibleJobs, "evaluated");
  const shortlisted = sum(visibleJobs, "shortlisted");
  const evaluatedDays = timeToStage
    .map(row => row.days_to_evaluated)
    .filter(value => value != null && Number.isFinite(Number(value)))
    .map(Number);
  const avgDaysToEvaluated = evaluatedDays.length
    ? evaluatedDays.reduce((total, value) => total + value, 0) / evaluatedDays.length
    : null;
  const selectedJob = jobId ? visibleJobs[0] : null;
  const scoreSamples = jobId
    ? selectedJob?.score_samples ?? 0
    : currentEvaluationCount ?? 0;
  const avgScore = jobId
    ? (selectedJob?.avg_score == null ? null : Number(selectedJob.avg_score))
    : (kpiRows?.[0]?.avg_score == null ? null : Number(kpiRows[0].avg_score));

  return {
    jobPerformance: visibleJobs,
    scoreDistribution,
    assessmentFunnel: visibleAssessments,
    timeToStage,
    kpis: {
      completionRate: invited ? completed / invited * 100 : null,
      completed,
      invited,
      avgScore,
      scoreSamples,
      avgDaysToEvaluated,
      timeSamples: evaluatedDays.length,
      shortlistRate: evaluated ? shortlisted / evaluated * 100 : null,
      shortlisted,
      evaluated,
    },
    filterInfo: { days: dayRange, fromDate },
  };
}

async function loadJobScopedSkillRows(supabase, orgId, jobId) {
  const applications = await allRows(
    supabase.from("v_application_overview")
      .select("application_id,evaluation_id")
      .eq("organization_id", orgId).eq("job_id", jobId)
      .not("evaluation_id", "is", null)
      .order("application_id"),
  );
  const evaluationIds = [...new Set(applications.map(row => row.evaluation_id).filter(Boolean))];
  if (!evaluationIds.length) return [];

  const scoreRows = (await Promise.all(batches(evaluationIds, FILTER_ID_BATCH_SIZE).map(ids =>
    allRows(supabase.from("skill_scores")
      .select("skill_id,score")
      .in("evaluation_id", ids)
      .order("skill_id")),
  ))).flat();
  const skillIds = [...new Set(scoreRows.map(row => row.skill_id))];
  if (!skillIds.length) return [];
  const { data: skills, error } = await supabase.from("skills")
    .select("id,name,category").in("id", skillIds);
  if (error) raise(error);
  const skillById = new Map((skills ?? []).map(skill => [skill.id, skill]));
  const skillStats = new Map();
  for (const row of scoreRows) {
    const stat = skillStats.get(row.skill_id) ?? { total: 0, n: 0 };
    stat.total += Number(row.score);
    stat.n += 1;
    skillStats.set(row.skill_id, stat);
  }
  return [...skillStats.entries()].map(([skillId, stat]) => ({
    skill_id: skillId,
    skill: skillById.get(skillId)?.name ?? "Skill",
    category: skillById.get(skillId)?.category ?? "other",
    candidates_assessed: stat.n,
    avg_score: stat.total / stat.n,
  }));
}

async function loadBenchmarks(supabase, orgId, jobId) {
  const selectedJobResult = jobId
    ? await supabase.from("jobs").select("id")
      .eq("organization_id", orgId).eq("id", jobId).is("deleted_at", null)
    : null;
  if (selectedJobResult?.error) raise(selectedJobResult.error);
  const jobIds = jobId
    ? (selectedJobResult.data ?? []).map(row => row.id)
    : (await listAnalyticsJobs(supabase, orgId)).map(row => row.id);
  if (!jobIds.length) return [];
  return (await Promise.all(batches(jobIds, FILTER_ID_BATCH_SIZE).map(ids =>
    allRows(supabase.from("job_skills")
      .select("job_id,skill_id,target_score")
      .in("job_id", ids)
      .order("skill_id")),
  ))).flat();
}

export async function getSkillInsights(supabase, orgId, { category = "", jobId = "" } = {}) {
  const [viewRows, benchmarkRows] = await Promise.all([
    allRows(
      supabase.from("v_skill_insights")
        .select("organization_id,skill_id,skill,category,candidates_assessed,avg_score,median_score")
        .eq("organization_id", orgId)
        .order("avg_score", { ascending: false }),
    ),
    loadBenchmarks(supabase, orgId, jobId),
  ]);
  const baseRows = jobId ? await loadJobScopedSkillRows(supabase, orgId, jobId) : viewRows;
  const targets = new Map();
  for (const row of benchmarkRows) {
    const target = targets.get(row.skill_id) ?? { total: 0, n: 0 };
    target.total += Number(row.target_score);
    target.n += 1;
    targets.set(row.skill_id, target);
  }

  return baseRows
    .filter(row => !category || row.category === category)
    .map(row => {
      const n = Number(row.candidates_assessed) || 0;
      const average = n >= 3 && row.avg_score != null ? Number(row.avg_score) : null;
      const target = targets.get(row.skill_id);
      const targetN = target?.n ?? 0;
      const avgTarget = targetN && (jobId || targetN >= 3) ? target.total / targetN : null;
      return {
        skill_id: row.skill_id,
        skill: row.skill,
        category: row.category,
        n,
        avg_score: average,
        avg_target: avgTarget,
        target_n: targetN,
        gap: average == null || avgTarget == null ? null : average - avgTarget,
      };
    })
    .sort((left, right) => (right.avg_score ?? -1) - (left.avg_score ?? -1));
}
