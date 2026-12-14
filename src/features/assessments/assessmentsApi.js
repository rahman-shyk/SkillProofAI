function apiError(error) {
  if (error.code === "42501") throw new Error("You don't have permission to make this change.");
  throw error;
}

async function functionErrorMessage(error) {
  const status = error.context?.status;
  if (error.context && typeof error.context.json === "function") {
    try {
      const body = await error.context.clone().json();
      if (typeof body.error === "string" && body.error) {
        const detail = typeof body.detail === "string" ? body.detail.trim() : "";
        return detail ? `${body.error} Details: ${detail}` : body.error;
      }
    } catch {
      // Use the SDK message when the function response isn't JSON.
    }
  }
  if (status === 429) return "Hourly AI limit reached. Try again later.";
  return error.message || "Assessment generation failed. Please try again.";
}

export async function generateAssessmentDraft(supabase, payload) {
  const { data, error } = await supabase.functions.invoke("generate-assessment", { body: payload });
  if (error) throw new Error(await functionErrorMessage(error));
  if (!data?.draft || !data?.ai_run_id) throw new Error("The assessment generator returned an incomplete response.");
  return data;
}

export async function saveDraftAssessment(supabase, { orgId, jobId, aiRunId, draft, durationMinutes }) {
  requireUuid(orgId, "Organization ID");
  requireUuid(jobId, "Job ID");
  const { data: jobSkills, error: jobSkillsError } = await supabase.from("job_skills")
    .select("skill_id,skills(slug)").eq("job_id", jobId);
  if (jobSkillsError) apiError(jobSkillsError);
  const skillIdsBySlug = new Map(jobSkills.map(row => [row.skills?.slug, row.skill_id]));

  const { data: assessment, error: assessmentError } = await supabase.from("assessments").insert({
    organization_id: orgId,
    job_id: jobId,
    title: draft.title,
    description: draft.description,
    instructions: draft.instructions,
    status: "draft",
    duration_minutes: durationMinutes,
    generated_by_ai: true,
    ai_run_id: aiRunId,
  }).select("id").single();
  if (assessmentError) apiError(assessmentError);
  requireUuid(assessment.id, "Assessment ID");

  try {
    const tasks = draft.tasks.map((task, index) => ({
      assessment_id: assessment.id,
      position: index + 1,
      title: task.title,
      prompt: task.prompt,
      task_type: task.task_type,
      language: task.language,
      starter_code: task.starter_code,
      options: task.options,
      max_points: task.max_points,
    }));
    const { data: savedTasks, error: tasksError } = await supabase.from("assessment_tasks")
      .insert(tasks).select("id,position");
    if (tasksError) apiError(tasksError);
    const taskIdsByPosition = new Map(savedTasks.map(task => [task.position, task.id]));
    const checks = [];
    const rubrics = [];
    const taskSkills = [];

    draft.tasks.forEach((task, index) => {
      const taskId = taskIdsByPosition.get(index + 1);
      if (!taskId) throw new Error(`Saved task ${index + 1} could not be matched to its assessment task.`);
      task.checks.forEach((check, checkIndex) => checks.push({
        task_id: taskId,
        name: check.name,
        check_type: check.check_type,
        spec: check.spec,
        points: check.points,
        position: checkIndex + 1,
      }));
      task.rubric.forEach((criterion, criterionIndex) => rubrics.push({
        task_id: taskId,
        name: criterion.name,
        description: criterion.description,
        max_points: criterion.max_points,
        position: criterionIndex + 1,
      }));
      task.skill_slugs.forEach(slug => {
        const skillId = skillIdsBySlug.get(slug);
        if (!skillId) throw new Error(`The job skill "${slug}" is no longer available. Regenerate the assessment.`);
        taskSkills.push({ task_id: taskId, skill_id: skillId, weight: 1 });
      });
    });

    if (checks.length) {
      const { error } = await supabase.from("task_checks").insert(checks);
      if (error) apiError(error);
    }
    if (rubrics.length) {
      const { error } = await supabase.from("task_rubric_criteria").insert(rubrics);
      if (error) apiError(error);
    }
    if (taskSkills.length) {
      const { error } = await supabase.from("task_skills").insert(taskSkills);
      if (error) apiError(error);
    }
    return { id: assessment.id };
  } catch (error) {
    const { error: cleanupError } = await supabase.from("assessments").delete().eq("id", assessment.id);
    if (cleanupError) {
      throw new Error(`Could not save the assessment (${error.message}) or clean up its incomplete record (${cleanupError.message}).`, { cause: error });
    }
    throw error;
  }
}

export const ASSESSMENT_PAGE_SIZE = 20;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isAssessmentId(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function requireUuid(value, label) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new Error(`${label} is missing or invalid.`);
  }
}

function throwAssessmentError(error) {
  if (error.code === "23505") throw new Error("That assessment record already exists.");
  if (error.code === "42501") throw new Error("You don't have permission to make this change.");
  throw error;
}

export async function listAssessmentJobs(supabase, orgId) {
  requireUuid(orgId, "Organization ID");
  const { data, error } = await supabase.from("jobs")
    .select("id,title,status").eq("organization_id", orgId).is("deleted_at", null)
    .order("title");
  if (error) throwAssessmentError(error);
  return data;
}

export async function listAssessments(supabase, orgId, { jobId, status, search = "", page = 1 } = {}) {
  requireUuid(orgId, "Organization ID");
  let query = supabase.from("assessments").select(
    "id,organization_id,job_id,title,status,duration_minutes,generated_by_ai,created_at,updated_at,job:jobs(title),assessment_tasks(count),invitations(count)",
    { count: "exact" },
  ).eq("organization_id", orgId).is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .range((page - 1) * ASSESSMENT_PAGE_SIZE, page * ASSESSMENT_PAGE_SIZE - 1);
  if (jobId) query = query.eq("job_id", jobId);
  if (status) query = query.eq("status", status);
  if (search.trim()) query = query.ilike("title", `%${search.trim()}%`);
  const { data, error, count } = await query;
  if (error) throwAssessmentError(error);
  return { assessments: data, count: count ?? 0 };
}

export async function createAssessment(supabase, orgId, jobId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(jobId, "Job ID");
  const { data, error } = await supabase.from("assessments").insert({
    organization_id: orgId,
    job_id: jobId,
    title: "Untitled assessment",
    status: "draft",
  }).select("id").single();
  if (error) throwAssessmentError(error);
  return data;
}

export async function getAssessment(supabase, orgId, assessmentId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(assessmentId, "Assessment ID");
  const [{ data, error }, { count, error: invitationError }] = await Promise.all([
    supabase.from("assessments").select(
      "id,organization_id,job_id,title,description,instructions,status,duration_minutes,passing_percentage,max_attempts,generated_by_ai,ai_run_id,published_at,created_at,updated_at,job:jobs(title),assessment_tasks(id,assessment_id,position,title,prompt,task_type,language,starter_code,options,max_points,task_checks(id,name,check_type,spec,points,position),task_rubric_criteria(id,name,description,max_points,position),task_skills(skill_id,weight,skills(id,name)))",
    ).eq("id", assessmentId).eq("organization_id", orgId).is("deleted_at", null).maybeSingle(),
    supabase.from("invitations").select("id", { count: "exact", head: true }).eq("assessment_id", assessmentId),
  ]);
  if (error) throwAssessmentError(error);
  if (invitationError) throwAssessmentError(invitationError);
  if (!data) return null;
  data.invitation_count = count ?? 0;
  data.assessment_tasks = (data.assessment_tasks ?? []).sort((a, b) => a.position - b.position);
  data.assessment_tasks.forEach(task => {
    task.task_checks = (task.task_checks ?? []).sort((a, b) => a.position - b.position);
    task.task_rubric_criteria = (task.task_rubric_criteria ?? []).sort((a, b) => a.position - b.position);
  });
  return data;
}

export async function getAssessmentPreview(supabase, orgId, assessmentId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(assessmentId, "Assessment ID");
  const { data, error } = await supabase.from("assessments").select(
    "id,title,description,instructions,status,duration_minutes,job:jobs(title),assessment_tasks(id,position,title,prompt,task_type,language,starter_code,options,max_points)",
  ).eq("id", assessmentId).eq("organization_id", orgId).is("deleted_at", null).maybeSingle();
  if (error) throwAssessmentError(error);
  if (data) data.assessment_tasks = (data.assessment_tasks ?? []).sort((a, b) => a.position - b.position);
  return data;
}

export async function getAssessmentJobSkills(supabase, jobId) {
  requireUuid(jobId, "Job ID");
  const { data, error } = await supabase.from("job_skills")
    .select("skill_id,skills(id,name)").eq("job_id", jobId);
  if (error) throwAssessmentError(error);
  return data.map(row => ({ id: row.skill_id, name: row.skills?.name ?? "Skill" }));
}

export async function updateAssessment(supabase, orgId, assessmentId, values) {
  requireUuid(orgId, "Organization ID");
  requireUuid(assessmentId, "Assessment ID");
  const allowed = ["title", "description", "instructions", "duration_minutes", "passing_percentage", "max_attempts", "status"];
  const changes = Object.fromEntries(Object.entries(values).filter(([key]) => allowed.includes(key)));
  const { data, error } = await supabase.from("assessments").update(changes)
    .eq("id", assessmentId).eq("organization_id", orgId).is("deleted_at", null)
    .select("id,status,published_at,updated_at").single();
  if (error) throwAssessmentError(error);
  return data;
}

export async function addAssessmentTask(supabase, assessmentId, position, taskType) {
  requireUuid(assessmentId, "Assessment ID");
  const options = taskType === "multiple_choice"
    ? ["a", "b", "c"].map(id => ({ id, text: "" }))
    : null;
  const { data, error } = await supabase.from("assessment_tasks").insert({
    assessment_id: assessmentId,
    position,
    title: "New task",
    prompt: "",
    task_type: taskType,
    options,
    max_points: 10,
  }).select("id").single();
  if (error) throwAssessmentError(error);
  if (taskType === "multiple_choice") {
    const { error: checkError } = await supabase.from("task_checks").insert({
      task_id: data.id,
      name: "Correct answer",
      check_type: "mcq_answer",
      spec: { correct: ["a"] },
      points: 10,
      position: 1,
    });
    if (checkError) {
      const { error: cleanupError } = await supabase.from("assessment_tasks").delete().eq("id", data.id);
      if (cleanupError) {
        throw new Error(`Could not create the multiple-choice answer key (${checkError.message}) or remove its task (${cleanupError.message}).`, { cause: checkError });
      }
      throwAssessmentError(checkError);
    }
  }
  return data;
}

export async function updateAssessmentTask(supabase, taskId, task) {
  requireUuid(taskId, "Task ID");
  if (task.title.trim().length < 2) throw new Error("Task title must be at least 2 characters.");
  if (!Number.isFinite(Number(task.max_points)) || Number(task.max_points) <= 0) {
    throw new Error("Task points must be greater than zero.");
  }
  const { error } = await supabase.from("assessment_tasks").update({
    title: task.title,
    prompt: task.prompt,
    task_type: task.task_type,
    language: task.language || null,
    starter_code: task.starter_code || null,
    options: task.task_type === "multiple_choice" ? task.options : null,
    max_points: Number(task.max_points),
  }).eq("id", taskId).select("id").single();
  if (error) throwAssessmentError(error);
}

async function syncTaskRows(supabase, table, taskId, rows) {
  requireUuid(taskId, "Task ID");
  const { data: current, error: readError } = await supabase.from(table).select("id").eq("task_id", taskId);
  if (readError) throwAssessmentError(readError);
  const prepared = rows.map((row, index) => table === "task_checks" ? {
    id: row.id || crypto.randomUUID(),
    task_id: taskId,
    name: row.name,
    check_type: row.check_type,
    spec: row.spec,
    points: Number(row.points),
    position: index + 1,
  } : {
    id: row.id || crypto.randomUUID(),
    task_id: taskId,
    name: row.name,
    description: row.description ?? "",
    max_points: Number(row.max_points),
    position: index + 1,
  });
  if (prepared.length) {
    const { data, error } = await supabase.from(table).upsert(prepared, { onConflict: "id" }).select("id");
    if (error) throwAssessmentError(error);
    if (data.length !== prepared.length) throw new Error("Not all task criteria were saved. Check your access and try again.");
  }
  const keep = new Set(prepared.map(row => row.id));
  const removed = current.map(row => row.id).filter(id => !keep.has(id));
  if (removed.length) {
    const { error } = await supabase.from(table).delete().eq("task_id", taskId).in("id", removed);
    if (error) throwAssessmentError(error);
  }
}

export async function saveAssessmentTaskSection(supabase, task, section) {
  requireUuid(task?.id, "Task ID");
  if (section === "basics" || section === "options") await updateAssessmentTask(supabase, task.id, task);
  if (section === "checks" || section === "basics" || section === "options") {
    const checks = task.task_type === "multiple_choice"
      ? [{
        ...task.task_checks.find(check => check.check_type === "mcq_answer"),
        name: "Correct answer",
        check_type: "mcq_answer",
        spec: { correct: task.correct_option_id ? [task.correct_option_id] : [] },
        points: Number(task.max_points),
      }]
      : task.task_checks;
    await syncTaskRows(supabase, "task_checks", task.id, checks);
  }
  if (section === "rubric") {
    await syncTaskRows(supabase, "task_rubric_criteria", task.id, task.task_rubric_criteria);
  }
  if (section === "skills") {
    const { data: current, error: readError } = await supabase.from("task_skills")
      .select("skill_id").eq("task_id", task.id);
    if (readError) throwAssessmentError(readError);
    const selected = new Set(task.skill_ids);
    const removed = current.map(row => row.skill_id).filter(id => !selected.has(id));
    if (removed.length) {
      const { error } = await supabase.from("task_skills").delete().eq("task_id", task.id).in("skill_id", removed);
      if (error) throwAssessmentError(error);
    }
    const rows = task.skill_ids.map(skill_id => ({
      task_id: task.id,
      skill_id,
      weight: current.find(row => row.skill_id === skill_id)?.weight ?? 1,
    }));
    if (rows.length) {
      const { data, error } = await supabase.from("task_skills").upsert(rows, { onConflict: "task_id,skill_id" }).select("skill_id");
      if (error) throwAssessmentError(error);
      if (data.length !== rows.length) throw new Error("Not all task skills were saved. Check your access and try again.");
    }
  }
}

export async function saveAssessmentTask(supabase, task) {
  requireUuid(task?.id, "Task ID");
  await updateAssessmentTask(supabase, task.id, task);
  const checks = task.task_type === "multiple_choice"
    ? [{
      ...task.task_checks.find(check => check.check_type === "mcq_answer"),
      name: "Correct answer",
      check_type: "mcq_answer",
      spec: { correct: task.correct_option_id ? [task.correct_option_id] : [] },
      points: Number(task.max_points),
    }]
    : task.task_checks;
  await syncTaskRows(supabase, "task_checks", task.id, checks);
  await syncTaskRows(supabase, "task_rubric_criteria", task.id, task.task_rubric_criteria);
  const { data: currentSkills, error: skillReadError } = await supabase.from("task_skills")
    .select("skill_id").eq("task_id", task.id);
  if (skillReadError) throwAssessmentError(skillReadError);
  const selectedSkills = new Set(task.skill_ids);
  const removedSkills = currentSkills.map(row => row.skill_id).filter(id => !selectedSkills.has(id));
  if (removedSkills.length) {
    const { error } = await supabase.from("task_skills").delete().eq("task_id", task.id).in("skill_id", removedSkills);
    if (error) throwAssessmentError(error);
  }
  const skills = task.skill_ids.map(skill_id => ({
    task_id: task.id,
    skill_id,
    weight: currentSkills.find(row => row.skill_id === skill_id)?.weight ?? 1,
  }));
  if (skills.length) {
    const { data, error } = await supabase.from("task_skills").upsert(skills, { onConflict: "task_id,skill_id" }).select("skill_id");
    if (error) throwAssessmentError(error);
    if (data.length !== skills.length) throw new Error("Not all task skills were saved. Check your access and try again.");
  }
}

export async function reorderAssessmentTasks(supabase, tasks) {
  if (!tasks.length) return;
  const assessmentIds = new Set(tasks.map(task => {
    requireUuid(task.assessment_id, "Assessment ID");
    requireUuid(task.id, "Task ID");
    return task.assessment_id;
  }));
  if (assessmentIds.size !== 1) throw new Error("Tasks from only one assessment can be reordered at a time.");
  const rows = tasks.map((task, index) => ({
    id: task.id,
    assessment_id: task.assessment_id,
    position: index + 1,
    title: task.title,
    prompt: task.prompt,
    task_type: task.task_type,
    language: task.language || null,
    starter_code: task.starter_code || null,
    options: task.task_type === "multiple_choice" ? task.options : null,
    max_points: Number(task.max_points),
  }));
  const { data, error } = await supabase.from("assessment_tasks").upsert(rows, { onConflict: "id" }).select("id");
  if (error) throwAssessmentError(error);
  if (data.length !== rows.length) throw new Error("Not all task positions were updated. Check your access and try again.");
}

export async function deleteAssessmentTask(supabase, assessmentId, tasks, taskId) {
  requireUuid(assessmentId, "Assessment ID");
  requireUuid(taskId, "Task ID");
  const { error } = await supabase.from("assessment_tasks").delete().eq("id", taskId).select("id").single();
  if (error) throwAssessmentError(error);
  await reorderAssessmentTasks(supabase, tasks.filter(task => task.id !== taskId).map((task, index) => ({
    ...task,
    assessment_id: assessmentId,
    position: index + 1,
  })));
}

export async function setAssessmentStatus(supabase, orgId, assessmentId, status) {
  return updateAssessment(supabase, orgId, assessmentId, { status });
}

export async function softDeleteAssessment(supabase, orgId, assessmentId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(assessmentId, "Assessment ID");
  const [{ data: assessment, error: assessmentError }, { count, error: invitationError }] = await Promise.all([
    supabase.from("assessments").select("id,status").eq("id", assessmentId)
      .eq("organization_id", orgId).is("deleted_at", null).maybeSingle(),
    supabase.from("invitations").select("id", { count: "exact", head: true }).eq("assessment_id", assessmentId),
  ]);
  if (assessmentError) throwAssessmentError(assessmentError);
  if (invitationError) throwAssessmentError(invitationError);
  if (!assessment) throw new Error("This assessment could not be found.");
  if (assessment.status !== "draft" || count) throw new Error("Only draft assessments with no invitations can be deleted.");
  const { error } = await supabase.from("assessments").update({ deleted_at: new Date().toISOString() })
    .eq("id", assessmentId).eq("organization_id", orgId).eq("status", "draft").is("deleted_at", null)
    .select("id").single();
  if (error) throwAssessmentError(error);
}

export async function duplicateAssessment(supabase, orgId, assessmentId) {
  requireUuid(orgId, "Organization ID");
  requireUuid(assessmentId, "Assessment ID");
  const source = await getAssessment(supabase, orgId, assessmentId);
  if (!source) throw new Error("This assessment could not be found.");
  const { data: copy, error: copyError } = await supabase.from("assessments").insert({
    organization_id: orgId,
    job_id: source.job_id,
    title: `${source.title.slice(0, 153)} (copy)`,
    description: source.description,
    instructions: source.instructions,
    status: "draft",
    duration_minutes: source.duration_minutes,
    passing_percentage: source.passing_percentage,
    max_attempts: source.max_attempts,
    generated_by_ai: source.generated_by_ai,
    ai_run_id: source.ai_run_id,
  }).select("id").single();
  if (copyError) throwAssessmentError(copyError);

  try {
    const tasks = source.assessment_tasks.map((task, index) => ({
      assessment_id: copy.id,
      position: index + 1,
      title: task.title,
      prompt: task.prompt,
      task_type: task.task_type,
      language: task.language,
      starter_code: task.starter_code,
      options: task.options,
      max_points: task.max_points,
    }));
    if (tasks.length) {
      const { data: inserted, error } = await supabase.from("assessment_tasks").insert(tasks).select("id,position");
      if (error) throwAssessmentError(error);
      const idByPosition = new Map(inserted.map(task => [task.position, task.id]));
      const checks = [];
      const rubrics = [];
      const skills = [];
      source.assessment_tasks.forEach((task, index) => {
        const taskId = idByPosition.get(index + 1);
        task.task_checks.forEach(check => checks.push({
          task_id: taskId, name: check.name, check_type: check.check_type, spec: check.spec,
          points: check.points, position: check.position,
        }));
        task.task_rubric_criteria.forEach(criterion => rubrics.push({
          task_id: taskId, name: criterion.name, description: criterion.description,
          max_points: criterion.max_points, position: criterion.position,
        }));
        task.task_skills.forEach(skill => skills.push({ task_id: taskId, skill_id: skill.skill_id, weight: skill.weight }));
      });
      for (const [table, rows] of [["task_checks", checks], ["task_rubric_criteria", rubrics], ["task_skills", skills]]) {
        if (!rows.length) continue;
        const { error: childError } = await supabase.from(table).insert(rows);
        if (childError) throwAssessmentError(childError);
      }
    }
    return { id: copy.id };
  } catch (error) {
    const { error: cleanupError } = await supabase.from("assessments").delete().eq("id", copy.id);
    if (cleanupError) {
      throw new Error(`Could not duplicate the assessment (${error.message}) or clean up its incomplete copy (${cleanupError.message}).`, { cause: error });
    }
    throw error;
  }
}
