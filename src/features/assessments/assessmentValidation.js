export function validateForPublish(assessment, tasks) {
  const issues = [];
  if (assessment.title?.trim().length < 2 || assessment.title?.trim().length > 160) {
    issues.push("Set an assessment title between 2 and 160 characters.");
  }
  if (!tasks.length) issues.push("Add at least one task.");
  if (!Number.isInteger(Number(assessment.duration_minutes)) || Number(assessment.duration_minutes) < 5 || Number(assessment.duration_minutes) > 480) {
    issues.push("Set a duration between 5 and 480 minutes.");
  }
  if (!Number.isFinite(Number(assessment.passing_percentage)) || Number(assessment.passing_percentage) < 0 || Number(assessment.passing_percentage) > 100) {
    issues.push("Set a passing percentage between 0 and 100.");
  }
  if (!Number.isInteger(Number(assessment.max_attempts)) || Number(assessment.max_attempts) < 1 || Number(assessment.max_attempts) > 5) {
    issues.push("Set maximum attempts between 1 and 5.");
  }
  const totalPoints = tasks.reduce((sum, task) => sum + Number(task.max_points || 0), 0);
  if (totalPoints < 50 || totalPoints > 100) issues.push(`Task points must total 50–100 (currently ${totalPoints}).`);

  tasks.forEach((task, index) => {
    const label = `Task ${index + 1}`;
    if (task.title?.trim().length < 2) issues.push(`${label} needs a title at least 2 characters long.`);
    if (!Number.isFinite(Number(task.max_points)) || Number(task.max_points) <= 0) {
      issues.push(`${label} must have points greater than zero.`);
    }
    if (!task.prompt?.trim()) issues.push(`${label} needs a prompt.`);
    const hasCheck = task.task_checks.length || (task.task_type === "multiple_choice" && task.correct_option_id);
    if (!hasCheck && !task.task_rubric_criteria.length) {
      issues.push(`${label} needs at least one check or rubric criterion.`);
    }
    if (task.task_type === "multiple_choice") {
      const options = task.options ?? [];
      if (options.length < 3) issues.push(`${label} needs at least three answer options.`);
      if (options.some(option => !option.text?.trim())) issues.push(`${label} needs text for every answer option.`);
      if (!task.correct_option_id || !options.some(option => option.id === task.correct_option_id)) {
        issues.push(`${label} needs one correct answer.`);
      }
    }
    const rubricPoints = task.task_rubric_criteria.reduce((sum, criterion) => sum + Number(criterion.max_points || 0), 0);
    if (rubricPoints > Number(task.max_points)) issues.push(`${label} rubric points exceed its task points.`);
    if (task.task_rubric_criteria.some(criterion => !criterion.name?.trim() || Number(criterion.max_points) <= 0)) {
      issues.push(`${label} has an incomplete rubric criterion.`);
    }
  });
  return issues;
}
