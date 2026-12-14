function raise(error) {
  if (error.code === "42501") throw new Error("You don't have permission to complete this comparison.");
  if (error.code === "P0001") throw new Error(error.message);
  if (error.code === "23505") throw new Error("That comparison already exists.");
  throw error;
}

function uniqueIds(ids = []) {
  return [...new Set(ids.filter(id => typeof id === "string" && id.length > 0))];
}

export async function listComparisonJobs(supabase, orgId) {
  const { data, error } = await supabase.from("v_application_overview")
    .select("job_id,job_title")
    .eq("organization_id", orgId)
    .not("evaluation_id", "is", null)
    .order("job_title");
  if (error) raise(error);
  const jobs = new Map();
  for (const row of data ?? []) {
    if (row.job_id && !jobs.has(row.job_id)) {
      jobs.set(row.job_id, { id: row.job_id, title: row.job_title });
    }
  }
  return [...jobs.values()];
}

export async function listComparableCandidates(supabase, orgId, jobId) {
  const { data, error } = await supabase.from("v_application_overview")
    .select("application_id,job_id,job_title,candidate_id,full_name,email,stage,score,advisory_band,evaluation_id")
    .eq("organization_id", orgId)
    .eq("job_id", jobId)
    .not("evaluation_id", "is", null)
    .order("score", { ascending: false, nullsFirst: false });
  if (error) raise(error);
  return data ?? [];
}

export async function loadComparison(supabase, orgId, applicationIds, expectedJobId = "") {
  const ids = uniqueIds(applicationIds);
  if (!ids.length) return [];

  const { data: overviews, error: overviewError } = await supabase.from("v_application_overview")
    .select("application_id,organization_id,job_id,job_title,candidate_id,full_name,email,stage,score,advisory_band,evaluation_id")
    .eq("organization_id", orgId)
    .in("application_id", ids);
  if (overviewError) raise(overviewError);

  const overviewById = new Map((overviews ?? []).map(row => [row.application_id, row]));
  const validOverviews = (overviews ?? []).filter(row => row.evaluation_id);
  const jobIds = uniqueIds(validOverviews.map(row => row.job_id));
  if (jobIds.length > 1) throw new Error("Choose candidates for the same job to compare them.");
  if (expectedJobId && validOverviews.some(row => row.job_id !== expectedJobId)) {
    throw new Error("One or more selected candidates do not belong to this job.");
  }

  const evaluationIds = uniqueIds(validOverviews.map(row => row.evaluation_id));
  const [
    { data: evaluations, error: evaluationError },
    { data: skillRows, error: skillError },
    { data: insightRows, error: insightError },
    { data: taskRows, error: taskError },
    { data: jobSkillRows, error: jobSkillError },
  ] = await Promise.all([
    evaluationIds.length
      ? supabase.from("evaluations")
        .select("id,submission_id,final_percentage,percentage,advisory_band,confidence,review_status")
        .eq("organization_id", orgId).eq("is_current", true).in("id", evaluationIds)
      : Promise.resolve({ data: [], error: null }),
    evaluationIds.length
      ? supabase.from("skill_scores").select("evaluation_id,skill_id,score,skills(name)")
        .in("evaluation_id", evaluationIds)
      : Promise.resolve({ data: [], error: null }),
    evaluationIds.length
      ? supabase.from("evaluation_insights").select("evaluation_id,kind,body,position")
        .in("evaluation_id", evaluationIds).order("position")
      : Promise.resolve({ data: [], error: null }),
    evaluationIds.length
      ? supabase.from("task_evaluations")
        .select("evaluation_id,task_id,score,max_score,assessment_tasks(title,position,max_points)")
        .in("evaluation_id", evaluationIds)
      : Promise.resolve({ data: [], error: null }),
    jobIds.length
      ? supabase.from("job_skills").select("skill_id,target_score").eq("job_id", jobIds[0])
      : Promise.resolve({ data: [], error: null }),
  ]);
  for (const error of [evaluationError, skillError, insightError, taskError, jobSkillError]) {
    if (error) raise(error);
  }

  const submissionIds = uniqueIds((evaluations ?? []).map(row => row.submission_id));
  const { data: submissions, error: submissionError } = submissionIds.length
    ? await supabase.from("submissions")
      .select("id,time_spent_seconds,auto_submitted,invitation_id")
      .eq("organization_id", orgId).in("id", submissionIds)
    : { data: [], error: null };
  if (submissionError) raise(submissionError);

  const invitationIds = uniqueIds((submissions ?? []).map(row => row.invitation_id));
  const { data: invitations, error: invitationError } = invitationIds.length
    ? await supabase.from("invitations").select("id,assessment_id").in("id", invitationIds)
    : { data: [], error: null };
  if (invitationError) raise(invitationError);

  const evaluationById = new Map((evaluations ?? []).map(row => [row.id, row]));
  const submissionById = new Map((submissions ?? []).map(row => [row.id, row]));
  const invitationById = new Map((invitations ?? []).map(row => [row.id, row]));
  const targets = new Map((jobSkillRows ?? []).map(row => [row.skill_id, row.target_score]));
  const skillsByEvaluation = new Map();
  for (const row of skillRows ?? []) {
    const list = skillsByEvaluation.get(row.evaluation_id) ?? [];
    list.push({
      skill_id: row.skill_id,
      name: row.skills?.name ?? "Skill",
      score: row.score == null ? null : Number(row.score),
      target_score: targets.get(row.skill_id) ?? null,
    });
    skillsByEvaluation.set(row.evaluation_id, list);
  }
  const insightsByEvaluation = new Map();
  for (const row of insightRows ?? []) {
    const list = insightsByEvaluation.get(row.evaluation_id) ?? [];
    list.push(row);
    insightsByEvaluation.set(row.evaluation_id, list);
  }
  const tasksByEvaluation = new Map();
  for (const row of taskRows ?? []) {
    const list = tasksByEvaluation.get(row.evaluation_id) ?? [];
    list.push({
      ...row,
      title: row.assessment_tasks?.title ?? "Assessment task",
      position: row.assessment_tasks?.position ?? 0,
    });
    tasksByEvaluation.set(row.evaluation_id, list);
  }

  return ids.map(id => {
    const overview = overviewById.get(id);
    if (!overview) {
      return {
        application_id: id,
        full_name: "Deleted candidate",
        job_id: jobIds[0] ?? null,
        unavailable: true,
        skills: [],
        insights: [],
        tasks: [],
      };
    }
    const evaluation = overview.evaluation_id ? evaluationById.get(overview.evaluation_id) : null;
    const submission = evaluation ? submissionById.get(evaluation.submission_id) : null;
    const invitation = submission ? invitationById.get(submission.invitation_id) : null;
    return {
      ...overview,
      full_name: overview.full_name || "Deleted candidate",
      evaluation: evaluation ?? null,
      assessment_id: invitation?.assessment_id ?? null,
      time_spent_seconds: submission?.time_spent_seconds ?? null,
      auto_submitted: submission?.auto_submitted ?? false,
      unavailable: !evaluation,
      skills: evaluation ? skillsByEvaluation.get(evaluation.id) ?? [] : [],
      insights: evaluation ? insightsByEvaluation.get(evaluation.id) ?? [] : [],
      tasks: evaluation
        ? (tasksByEvaluation.get(evaluation.id) ?? []).sort((a, b) => a.position - b.position)
        : [],
    };
  });
}

export async function saveComparison(supabase, { orgId, jobId, name, applicationIds, createdBy }) {
  const ids = uniqueIds(applicationIds);
  const comparisonName = String(name ?? "").trim();
  if (ids.length < 2 || ids.length > 4) throw new Error("Select between 2 and 4 candidates.");
  if (!comparisonName || comparisonName.length > 120) throw new Error("Enter a name between 1 and 120 characters.");

  const { data: candidates, error: candidateError } = await supabase.from("v_application_overview")
    .select("application_id")
    .eq("organization_id", orgId).eq("job_id", jobId)
    .not("evaluation_id", "is", null).in("application_id", ids);
  if (candidateError) raise(candidateError);
  if ((candidates ?? []).length !== ids.length) {
    throw new Error("All candidates must have a current evaluation for the selected job.");
  }

  const { data: comparison, error: comparisonError } = await supabase.from("comparisons")
    .insert({ organization_id: orgId, job_id: jobId, name: comparisonName, created_by: createdBy })
    .select("id").single();
  if (comparisonError) raise(comparisonError);

  const { error: itemsError } = await supabase.from("comparison_items").insert(
    ids.map((applicationId, index) => ({
      comparison_id: comparison.id,
      application_id: applicationId,
      position: index + 1,
    })),
  );
  if (itemsError) {
    const { data: rolledBack, error: rollbackError } = await supabase.from("comparisons")
      .delete().eq("id", comparison.id).select("id").maybeSingle();
    if (rollbackError || !rolledBack) {
      throw new Error("Comparison items could not be saved, and the empty comparison could not be removed.");
    }
    raise(itemsError);
  }
  return comparison.id;
}

export async function listComparisons(supabase, orgId) {
  const { data: comparisons, error: comparisonError } = await supabase.from("comparisons")
    .select("id,job_id,name,created_by,created_at")
    .eq("organization_id", orgId).order("created_at", { ascending: false });
  if (comparisonError) raise(comparisonError);
  if (!comparisons?.length) return [];

  const comparisonIds = comparisons.map(row => row.id);
  const jobIds = uniqueIds(comparisons.map(row => row.job_id));
  const creatorIds = uniqueIds(comparisons.map(row => row.created_by));
  const [
    { data: items, error: itemError },
    { data: jobs, error: jobError },
    { data: creators, error: creatorError },
  ] = await Promise.all([
    supabase.from("comparison_items").select("comparison_id")
      .in("comparison_id", comparisonIds),
    supabase.from("jobs").select("id,title").eq("organization_id", orgId).in("id", jobIds),
    creatorIds.length
      ? supabase.from("profiles").select("id,full_name").in("id", creatorIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  for (const error of [itemError, jobError, creatorError]) {
    if (error) raise(error);
  }
  const counts = new Map();
  for (const item of items ?? []) counts.set(item.comparison_id, (counts.get(item.comparison_id) ?? 0) + 1);
  const jobById = new Map((jobs ?? []).map(row => [row.id, row.title]));
  const creatorById = new Map((creators ?? []).map(row => [row.id, row.full_name]));
  return comparisons.map(row => ({
    ...row,
    job_title: jobById.get(row.job_id) ?? "Deleted job",
    creator_name: creatorById.get(row.created_by) ?? "Former team member",
    candidate_count: counts.get(row.id) ?? 0,
  }));
}

export async function getComparison(supabase, orgId, comparisonId) {
  const { data: comparison, error: comparisonError } = await supabase.from("comparisons")
    .select("id,organization_id,job_id,name,created_by,created_at")
    .eq("organization_id", orgId).eq("id", comparisonId).maybeSingle();
  if (comparisonError) raise(comparisonError);
  if (!comparison) return null;

  const { data: items, error: itemError } = await supabase.from("comparison_items")
    .select("application_id,position").eq("comparison_id", comparisonId).order("position");
  if (itemError) raise(itemError);
  return { ...comparison, application_ids: (items ?? []).map(item => item.application_id) };
}

export async function deleteComparison(supabase, comparisonId) {
  const { data, error } = await supabase.from("comparisons").delete()
    .eq("id", comparisonId).select("id").maybeSingle();
  if (error) raise(error);
  if (!data) throw new Error("You don't have permission to delete this comparison.");
}

export async function shortlistMany(supabase, applicationIds, note = "") {
  const results = await Promise.all(uniqueIds(applicationIds).map(async applicationId => {
    try {
      const { error } = await supabase.rpc("set_application_stage", {
        p_application: applicationId,
        p_stage: "shortlisted",
        p_note: note.trim() || null,
      });
      return error
        ? { application_id: applicationId, success: false, error: error.message }
        : { application_id: applicationId, success: true };
    } catch (error) {
      return {
        application_id: applicationId,
        success: false,
        error: error instanceof Error ? error.message : "The request could not be completed.",
      };
    }
  }));
  return results;
}
