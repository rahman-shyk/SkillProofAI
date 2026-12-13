import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { generateAssessmentDraft, saveDraftAssessment } from "./assessmentsApi";

const DURATIONS = [30, 45, 60, 90];
const TASK_TYPES = [
  ["coding", "Coding"],
  ["frontend_build", "Frontend build"],
  ["multiple_choice", "Multiple choice"],
  ["short_answer", "Short answer"],
  ["file_upload", "File upload"],
];

export default function GenerateAssessmentModal({ job, close, toast }) {
  const navigate = useNavigate();
  const [duration, setDuration] = useState(60);
  const [numTasks, setNumTasks] = useState(3);
  const [taskTypes, setTaskTypes] = useState(["coding", "frontend_build"]);
  const [instructions, setInstructions] = useState("");
  const [draftResult, setDraftResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const actionLock = useRef(false);
  const hasSkills = (job?.job_skills?.length ?? 0) > 0;
  const skillNames = useMemo(() => (job?.job_skills ?? []).map(row => row.skills?.name).filter(Boolean), [job?.job_skills]);

  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === "Escape" && !busy) close();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, close]);

  function toggleTaskType(type) {
    setTaskTypes(current => current.includes(type) ? current.filter(value => value !== type) : [...current, type]);
  }

  async function generate() {
    if (actionLock.current) return;
    if (!job?.id) { setError("This job is unavailable. Reopen the generator from the job page."); return; }
    if (!hasSkills) return;
    if (!taskTypes.length) { setError("Choose at least one task type."); return; }
    actionLock.current = true;
    setBusy(true);
    setBusyAction("generate");
    setError("");
    try {
      const result = await generateAssessmentDraft(supabase, {
        job_id: job.id,
        duration_minutes: duration,
        num_tasks: numTasks,
        task_types: taskTypes,
        extra_instructions: instructions.trim(),
      });
      setDraftResult(result);
    } catch (reason) {
      setError(reason.message || "Could not generate an assessment. Please try again.");
    } finally {
      actionLock.current = false;
      setBusy(false);
      setBusyAction("");
    }
  }

  async function saveDraft() {
    if (!draftResult || actionLock.current) return;
    if (!job?.id || !job.organization_id) { setError("This job is unavailable. Reopen the generator from the job page."); return; }
    actionLock.current = true;
    setBusy(true);
    setBusyAction("save");
    setError("");
    try {
      const saved = await saveDraftAssessment(supabase, {
        orgId: job.organization_id,
        jobId: job.id,
        aiRunId: draftResult.ai_run_id,
        draft: draftResult.draft,
        durationMinutes: duration,
      });
      toast("Assessment saved as a draft");
      close();
      navigate(`/assessments/${saved.id}`);
    } catch (reason) {
      setError(reason.message || "Could not save the assessment draft.");
    } finally {
      actionLock.current = false;
      setBusy(false);
      setBusyAction("");
    }
  }

  return <div className="modal-backdrop assessment-generator-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget && !busy) close();
  }}>
    <section className="assessment-generator" role="dialog" aria-modal="true" aria-labelledby="assessment-generator-title">
      <header className="assessment-generator-header">
        <div><small>AI ASSESSMENT GENERATOR</small><h2 id="assessment-generator-title">{draftResult ? "Review assessment" : "Generate for this job"}</h2></div>
        <button type="button" className="icon-button" aria-label="Close assessment generator" disabled={busy} onClick={close}><X size={20} /></button>
      </header>
      <div className="assessment-generator-body">
        <div className="ai-review-notice" role="note">AI-generated. Review every task before publishing.</div>
        {!hasSkills && <div className="d-banner error">Add required skills to this job before generating an assessment.</div>}
        {!draftResult && <>
          <section className="generator-section">
            <h3>Job skills</h3>
            <div className="generator-skills">{skillNames.map(name => <span className="chip" key={name}>{name}</span>)}</div>
          </section>
          <fieldset className="generator-section">
            <legend>Duration</legend><div className="generator-radio-row">
              {DURATIONS.map(value => <label key={value}><input type="radio" name="assessment-duration" checked={duration === value} onChange={() => setDuration(value)} />{value} min</label>)}
            </div>
          </fieldset>
          <label className="generator-section generator-field">Number of tasks
            <select value={numTasks} onChange={event => setNumTasks(Number(event.target.value))}>
              {[2, 3, 4, 5].map(value => <option key={value} value={value}>{value} tasks</option>)}
            </select>
          </label>
          <fieldset className="generator-section">
            <legend>Task types</legend><div className="generator-type-grid">
              {TASK_TYPES.map(([value, label]) => <label key={value}><input type="checkbox" checked={taskTypes.includes(value)} onChange={() => toggleTaskType(value)} />{label}</label>)}
            </div>
          </fieldset>
          <label className="generator-section generator-field">Extra instructions
            <textarea maxLength={1000} rows={4} value={instructions} onChange={event => setInstructions(event.target.value)}
              placeholder="Any focus areas or constraints? (Optional)" />
            <small>{instructions.length}/1000 characters</small>
          </label>
        </>}
        {busy && <div className="generator-progress" role="status"><span className="auth-loading-spinner" /><strong>{busyAction === "save" ? "Saving draft…" : "Designing tasks… up to 60 s"}</strong></div>}
        {error && <div className="d-banner error" role="alert">{error}</div>}
        {draftResult && <section className="assessment-preview">
          <h3>{draftResult.draft.title}</h3>
          <p>{draftResult.draft.description}</p>
          <div className="assessment-preview-instructions"><strong>Candidate instructions</strong><p>{draftResult.draft.instructions}</p></div>
          {draftResult.draft.tasks.map((task, index) => <details className="preview-task" key={`${index}-${task.title}`} open={index === 0}>
            <summary><span>{index + 1}. {task.title}</span><b>{task.max_points} points</b></summary>
            <div className="preview-task-body">
              <p className="preview-task-type">{task.task_type.replace("_", " ")}{task.language ? ` · ${task.language}` : ""}</p>
              <pre>{task.prompt}</pre>
              {task.options?.length > 0 && <div><strong>Options</strong><ul>{task.options.map(option => <li key={option.id}>{option.id}. {option.text}</li>)}</ul></div>}
              <div><strong>Checks</strong>{task.checks.length ? <ul>{task.checks.map((check, checkIndex) => <li key={`${check.name}-${checkIndex}`}>{check.name} · {check.check_type} ({check.points} pts)</li>)}</ul> : <p>No automated checks.</p>}</div>
              <div><strong>Rubric</strong><ul>{task.rubric.map((criterion, criterionIndex) => <li key={`${criterion.name}-${criterionIndex}`}>{criterion.name} · {criterion.description} ({criterion.max_points} pts)</li>)}</ul></div>
            </div>
          </details>)}
        </section>}
      </div>
      <footer className="assessment-generator-footer">
        {draftResult ? <>
          <button type="button" className="secondary-button" disabled={busy} onClick={generate}>Regenerate</button>
          <button type="button" className="primary-button" disabled={busy} onClick={saveDraft}>{busy ? "Saving…" : "Save as draft"}</button>
        </> : <button type="button" className="primary-button" disabled={!hasSkills || busy} onClick={generate}>{busy ? "Generating…" : "Generate"}</button>}
      </footer>
    </section>
  </div>;
}
