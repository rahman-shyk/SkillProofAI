import { lazy, Suspense, useState } from "react";
import { FileUp } from "lucide-react";

const LazyCodeEditor = lazy(() => import("./CodeEditor"));
const MAX_FILE_BYTES = 25 * 1024 * 1024;

function answerText(answer, field) {
  return typeof answer?.[field] === "string" ? answer[field] : "";
}

export default function TaskAnswer({
  task, answer = {}, onChange, onFileUpload, mode = "candidate", onBlur, disabled = false,
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const options = Array.isArray(task.options) ? task.options : [];
  const selectedOptions = Array.isArray(answer.selected_options) ? answer.selected_options : [];
  const isCode = task.task_type === "coding" || task.task_type === "frontend_build";
  const files = Array.isArray(answer.files) ? answer.files : [];

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setUploadError("Files must be 25 MB or smaller.");
      return;
    }
    setUploadError("");
    if (!onFileUpload) {
      setUploadError("File uploads are not available in this preview.");
      return;
    }
    setUploading(true);
    try {
      await onFileUpload(task.id, file);
    } catch (error) {
      setUploadError(error.message || "The file could not be uploaded.");
    } finally {
      setUploading(false);
    }
  }

  function setText(field, value) {
    onChange(task.id, { [field]: value });
  }

  return <div className="portal-answer" onBlur={onBlur}>
    {task.task_type === "multiple_choice" && <fieldset className="portal-options">
      <legend>Choose one answer</legend>
      {options.map(option => <label className="portal-option" key={option.id}>
        <input type="radio" name={`answer-${task.id}`} value={option.id}
          checked={selectedOptions.includes(option.id)}
          disabled={disabled}
          onChange={() => onChange(task.id, { selected_options: [option.id] })}/>
        <span>{option.text}</span>
      </label>)}
      {!options.length && <p className="portal-muted">No answer choices are available.</p>}
    </fieldset>}

    {isCode && <div className="portal-answer-editor">
      <p className="portal-answer-label">Your code</p>
      <Suspense fallback={<div className="portal-editor-loading" role="status">Loading code editor…</div>}>
        <LazyCodeEditor value={answerText(answer, "answer_code") || task.starter_code || ""}
          language={task.language || "javascript"}
          ariaLabel={`Code answer for ${task.title || "this task"}`}
          disabled={disabled}
          onChange={value => onChange(task.id, {
            answer_code: value,
            language: task.language || "javascript",
          })}
          onBlur={onBlur}/>
      </Suspense>
      {task.task_type === "frontend_build" && <label className="portal-field">
        Repository URL (optional)
        <input type="url" value={answerText(answer, "repo_url")} onChange={event => setText("repo_url", event.target.value)}
          placeholder="https://github.com/…" autoComplete="url" disabled={disabled}/>
      </label>}
    </div>}

    {task.task_type === "short_answer" && <label className="portal-field">
      Your answer
      <textarea rows={9} value={answerText(answer, "answer_text")}
        onChange={event => setText("answer_text", event.target.value)}
        placeholder="Write your response here…" disabled={disabled}/>
    </label>}

    {task.task_type === "file_upload" && <div className="portal-file-answer">
      <label className="portal-upload-button"><FileUp size={17}/>{uploading ? "Uploading…" : "Choose a file"}
        <input type="file" onChange={handleFileChange} disabled={uploading || disabled}/>
      </label>
      <p className="portal-muted">Maximum file size: 25 MB.</p>
      {uploadError && <p className="portal-form-error" role="alert">{uploadError}</p>}
      {files.length > 0 && <ul className="portal-upload-list">{files.map(file =>
        <li key={file.id || file.storage_path || file.file_name}>{file.file_name}</li>)}</ul>}
      {mode === "preview" && <p className="portal-muted">Uploads are not stored in preview mode.</p>}
    </div>}
  </div>;
}
