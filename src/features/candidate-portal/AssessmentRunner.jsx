import { useEffect, useMemo, useState } from "react";
import { Check, Circle, Clock3, Send } from "lucide-react";
import { hasAnswer } from "./answerUtils";
import SafeMarkdown from "./SafeMarkdown";
import TaskAnswer from "./TaskAnswer";

function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  return [hours, minutes, remaining].map(value => String(value).padStart(2, "0")).join(":");
}

export default function AssessmentRunner({
  mode = "candidate", assessment, tasks = [], answers = {}, onAnswerChange, onFileUpload,
  remainingSeconds, saveStatus, offline, submitting, onSubmit, onTaskSwitch, onExitPreview,
}) {
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [previewSeconds, setPreviewSeconds] = useState((assessment?.duration_minutes || 0) * 60);
  const [previewAnswers, setPreviewAnswers] = useState({});
  const activeTaskId = tasks.some(item => item.id === selectedTaskId) ? selectedTaskId : tasks[0]?.id || null;
  const task = tasks.find(item => item.id === activeTaskId);
  const isPreview = mode === "preview";
  const visibleAnswers = isPreview ? previewAnswers : answers;

  useEffect(() => {
    if (!isPreview) return undefined;
    const timer = window.setInterval(() => setPreviewSeconds(seconds => Math.max(0, seconds - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [isPreview]);

  const unansweredCount = useMemo(() => tasks.filter(item => !hasAnswer(item, visibleAnswers[item.id])).length, [tasks, visibleAnswers]);
  const seconds = isPreview ? previewSeconds : Math.max(0, remainingSeconds || 0);
  const timerClass = seconds <= 120 ? "is-danger" : seconds <= 600 ? "is-warning" : "";

  function chooseTask(nextTaskId) {
    if (nextTaskId === activeTaskId) return;
    onTaskSwitch?.(activeTaskId);
    setSelectedTaskId(nextTaskId);
  }

  function changeAnswer(taskId, changes) {
    if (isPreview) {
      setPreviewAnswers(current => ({ ...current, [taskId]: { ...(current[taskId] || {}), ...changes } }));
    } else {
      onAnswerChange?.(taskId, changes);
    }
  }

  async function handlePreviewUpload(taskId, file) {
    setPreviewAnswers(current => ({
      ...current,
      [taskId]: { ...(current[taskId] || {}), files: [...(current[taskId]?.files || []), { file_name: file.name }] },
    }));
  }

  return <section className={`assessment-runner ${isPreview ? "is-preview" : ""}`}>
    <header className="runner-topbar">
      <div className="runner-title"><small>{isPreview ? "CANDIDATE PREVIEW" : "ASSESSMENT IN PROGRESS"}</small><strong>{assessment?.title || "Skills assessment"}</strong></div>
      <div className={`runner-clock ${timerClass}`} aria-label={`Time remaining ${formatTime(seconds)}`}>
        <Clock3 size={17}/><span>{formatTime(seconds)}</span>
      </div>
      <div className="runner-save-status" role="status">
        {isPreview ? "Preview mode · answers are not saved" : offline ? "Offline, retrying" : saveStatus || "Saved just now"}
      </div>
      <button className="primary-button runner-submit" type="button" disabled={submitting}
        onClick={isPreview ? onExitPreview : onSubmit}>
        {isPreview ? "Back to editor" : submitting ? "Submitting…" : <>Submit <Send size={15}/></>}
      </button>
    </header>
    {offline && !isPreview && <div className="runner-offline" role="alert">You're offline. Answers will retry when your connection returns.</div>}
    <div className="runner-workspace">
      <aside className="runner-task-list" aria-label="Assessment tasks">
        <div className="runner-task-list-heading"><strong>Tasks</strong><span>{tasks.length}</span></div>
        {tasks.map((item, index) => {
          const answered = hasAnswer(item, visibleAnswers[item.id]);
          return <button type="button" key={item.id} className={`runner-task-link ${item.id === task?.id ? "is-current" : ""}`}
            onClick={() => chooseTask(item.id)} aria-current={item.id === task?.id ? "step" : undefined}>
            <span className={`runner-task-dot ${answered ? "is-answered" : ""}`} aria-hidden="true">
              {answered ? <Check size={13}/> : <Circle size={12}/>}
            </span>
            <span><strong>{index + 1}. {item.title || item.task_type.replaceAll("_", " ")}</strong>
              <small>{answered ? "Answered" : "Not started"}</small></span>
          </button>;
        })}
      </aside>
      <div className="runner-task-pane">
        {task ? <>
          <div className="runner-question-heading">
            <div><small>TASK {tasks.findIndex(item => item.id === task.id) + 1} OF {tasks.length} · {task.task_type.replaceAll("_", " ").toUpperCase()}</small>
              <h1>{task.title}</h1></div>
            {task.max_points != null && <span className="runner-points">{task.max_points} pts</span>}
          </div>
          <div className="runner-prompt"><SafeMarkdown>{task.prompt || ""}</SafeMarkdown></div>
          <TaskAnswer task={task} answer={visibleAnswers[task.id]} mode={mode}
            disabled={!isPreview && submitting}
            onChange={changeAnswer}
            onFileUpload={isPreview ? handlePreviewUpload : onFileUpload}
            onBlur={() => !isPreview && onTaskSwitch?.(task.id)}/>
        </> : <div className="portal-card">No tasks are available for this assessment.</div>}
      </div>
    </div>
    {isPreview && <div className="runner-preview-footer">Preview only. Answers stay in memory and will not be submitted.</div>}
    {!isPreview && <div className="runner-progress-note">{unansweredCount} unanswered {unansweredCount === 1 ? "task" : "tasks"}</div>}
  </section>;
}
