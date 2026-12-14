export function hasAnswer(task, answer) {
  if (!answer) return false;
  if (task.task_type === "multiple_choice") return Array.isArray(answer.selected_options) && answer.selected_options.length > 0;
  if (task.task_type === "coding" || task.task_type === "frontend_build") {
    return Boolean(answer.answer_code?.trim() || answer.repo_url?.trim());
  }
  if (task.task_type === "file_upload") return Array.isArray(answer.files) && answer.files.length > 0;
  return Boolean(answer.answer_text?.trim());
}
