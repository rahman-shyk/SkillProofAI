import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Eye, Plus, Send, Copy, GripVertical } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import {
  addAssessmentTask, createAssessment, deleteAssessmentTask, duplicateAssessment, getAssessment,
  getAssessmentJobSkills, listAssessmentJobs, reorderAssessmentTasks, saveAssessmentTask,
  saveAssessmentTaskSection, setAssessmentStatus, updateAssessment, isAssessmentId,
} from "./assessmentsApi";
import { validateForPublish } from "./assessmentValidation";
import TaskEditor from "./TaskEditor";

const WRITERS = ["owner", "admin", "recruiter"];
const TASK_TYPES = ["coding", "frontend_build", "multiple_choice", "short_answer", "file_upload"];
const STATUS_CLASS = { draft: "draft", published: "active", archived: "rejected" };

function toEditorTask(task) {
  const checks = (task.task_checks ?? []).map(check => ({ ...check, local_id: check.id || crypto.randomUUID() }));
  const rubric = (task.task_rubric_criteria ?? []).map(criterion => ({ ...criterion, local_id: criterion.id || crypto.randomUUID() }));
  const answerCheck = checks.find(check => check.check_type === "mcq_answer");
  return {
    ...task,
    max_points: String(task.max_points),
    options: task.options ?? [],
    correct_option_id: answerCheck?.spec?.correct?.[0] ?? "",
    task_checks: checks,
    task_rubric_criteria: rubric,
    skill_ids: (task.task_skills ?? []).map(skill => skill.skill_id),
  };
}

function settingsFrom(assessment) {
  return {
    title: assessment.title ?? "",
    description: assessment.description ?? "",
    instructions: assessment.instructions ?? "",
    duration_minutes: String(assessment.duration_minutes ?? 60),
    passing_percentage: String(assessment.passing_percentage ?? 60),
    max_attempts: String(assessment.max_attempts ?? 1),
  };
}

async function fetchEditorData(orgId, assessmentId) {
  const data = await getAssessment(supabase, orgId, assessmentId);
  if (!data) throw new Error("This assessment could not be found.");
  const skills = await getAssessmentJobSkills(supabase, data.job_id);
  return { assessment: data, tasks: data.assessment_tasks.map(toEditorTask), skills };
}

export default function AssessmentEditorPage({ toast, creatingNew = false }) {
  const { assessmentId } = useParams();
  const { org, role } = useAuth();
  const orgId = org?.id ?? "";
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const canWrite = WRITERS.includes(role);
  const isNew = creatingNew || assessmentId === "new";
  const validAssessmentId = isNew || isAssessmentId(assessmentId);
  const requestedJobId = searchParams.get("jobId") ?? "";
  const [loadResult, setLoadResult] = useState(null);
  const [jobId, setJobId] = useState(requestedJobId);
  const [tasks, setTasks] = useState([]);
  const [assessment, setAssessment] = useState(null);
  const [settings, setSettings] = useState(null);
  const [jobSkills, setJobSkills] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [addType, setAddType] = useState("coding");
  const [saveStates, setSaveStates] = useState({});
  const [settingsState, setSettingsState] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [draggedId, setDraggedId] = useState("");
  const saveQueues = useRef({});
  const loadKey = `${orgId}:${assessmentId}`;
  const current = loadResult?.key === loadKey ? loadResult : null;
  const selectedTask = tasks.find(task => task.id === selectedId) ?? null;
  const locked = Boolean(assessment?.invitation_count);
  const readOnly = !canWrite || locked;

  const publishAssessment = useMemo(() => ({
    ...assessment,
    ...settings,
    duration_minutes: Number(settings?.duration_minutes),
  }), [assessment, settings]);
  const publishIssues = useMemo(() => validateForPublish(publishAssessment, tasks), [publishAssessment, tasks]);

  useEffect(() => {
    if (!publishOpen || busy) return undefined;
    const onKeyDown = event => {
      if (event.key === "Escape") setPublishOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [publishOpen, busy]);

  useEffect(() => {
    if (!orgId) return undefined;
    if (!isNew && (!assessmentId || !validAssessmentId)) return undefined;
    let active = true;
    if (isNew) {
      listAssessmentJobs(supabase, orgId).then(data => {
        if (!active) return;
        setJobs(data);
        setJobId(currentJobId => currentJobId || requestedJobId);
        setLoadResult({ key: loadKey, error: "" });
      }).catch(reason => {
        if (active) setLoadResult({ key: loadKey, error: reason.message || "Could not load jobs." });
      });
    } else {
      fetchEditorData(orgId, assessmentId).then(({ assessment: data, tasks: mappedTasks, skills }) => {
        if (!active) return;
        setAssessment(data);
        setSettings(settingsFrom(data));
        setTasks(mappedTasks);
        setJobSkills(skills);
        setSelectedId(currentId => mappedTasks.some(task => task.id === currentId) ? currentId : (mappedTasks[0]?.id ?? ""));
        setLoadResult({ key: loadKey, error: "" });
      }).catch(reason => {
        if (active) setLoadResult({ key: loadKey, error: reason.message || "Could not load this assessment." });
      });
    }
    return () => { active = false; };
  }, [orgId, isNew, validAssessmentId, requestedJobId, assessmentId, loadKey]);

  async function startDraft(event) {
    event.preventDefault();
    if (!jobId) {
      setActionError("Choose a job for this assessment.");
      return;
    }
    setBusy(true);
    setActionError("");
    try {
      const created = await createAssessment(supabase, orgId, jobId);
      toast("Draft assessment created");
      navigate(`/assessments/${created.id}`, { replace: true });
    } catch (reason) {
      setActionError(reason.message || "Could not create the draft.");
    } finally {
      setBusy(false);
    }
  }

  function updateTask(task) {
    setTasks(currentTasks => currentTasks.map(row => row.id === task.id ? task : row));
    setSaveStates(currentStates => ({ ...currentStates, [task.id]: "" }));
  }

  function updateSetting(key, value) {
    setSettings(currentSettings => ({ ...currentSettings, [key]: value }));
    setSettingsState("");
  }

  function saveTaskSection(task, section) {
    if (readOnly) return Promise.resolve();
    const previous = saveQueues.current[task.id] ?? Promise.resolve();
    setSaveStates(currentStates => ({ ...currentStates, [task.id]: "Saving…" }));
    const next = previous.catch(() => {}).then(() => saveAssessmentTaskSection(supabase, task, section));
    saveQueues.current[task.id] = next;
    return next.then(() => {
      setSaveStates(currentStates => ({ ...currentStates, [task.id]: "Saved ✓" }));
      setActionError("");
    }).catch(reason => {
      setSaveStates(currentStates => ({ ...currentStates, [task.id]: "Error" }));
      setActionError(reason.message || "Could not save this task section.");
    });
  }

  async function saveSettings(event) {
    event?.preventDefault();
    if (readOnly || !settings) return;
    const title = settings.title.trim();
    const duration = Number(settings.duration_minutes);
    const passing = Number(settings.passing_percentage);
    const attempts = Number(settings.max_attempts);
    if (title.length < 2 || title.length > 160) { setActionError("Assessment title must be between 2 and 160 characters."); return; }
    if (!Number.isInteger(duration) || duration < 5 || duration > 480) { setActionError("Duration must be a whole number between 5 and 480 minutes."); return; }
    if (passing < 0 || passing > 100) { setActionError("Passing percentage must be between 0 and 100."); return; }
    if (attempts < 1 || attempts > 5) { setActionError("Maximum attempts must be between 1 and 5."); return; }
    setSettingsState("Saving…");
    setActionError("");
    try {
      const updated = await updateAssessment(supabase, orgId, assessment.id, {
        ...settings, title, duration_minutes: duration, passing_percentage: passing, max_attempts: attempts,
      });
      setAssessment(currentAssessment => ({
        ...currentAssessment, ...updated, title, description: settings.description, instructions: settings.instructions,
        duration_minutes: duration, passing_percentage: passing, max_attempts: attempts,
      }));
      setSettingsState("Saved ✓");
    } catch (reason) {
      setSettingsState("Error");
      setActionError(reason.message || "Could not save assessment settings.");
    }
  }

  async function addTask() {
    if (!canWrite || locked) return;
    setBusy(true);
    setActionError("");
    try {
      if (selectedTask && saveQueues.current[selectedTask.id]) await saveQueues.current[selectedTask.id];
      const created = await addAssessmentTask(supabase, assessment.id, tasks.length + 1, addType);
      const loaded = await fetchEditorData(orgId, assessment.id);
      setAssessment(loaded.assessment);
      setSettings(settingsFrom(loaded.assessment));
      setTasks(loaded.tasks);
      setJobSkills(loaded.skills);
      setSelectedId(created.id);
      toast("Task added");
    } catch (reason) {
      setActionError(reason.message || "Could not add this task.");
    } finally {
      setBusy(false);
    }
  }

  async function removeTask(task) {
    if (!window.confirm(`Delete "${task.title}"? This cannot be undone.`)) return;
    setBusy(true);
    setActionError("");
    try {
      if (saveQueues.current[task.id]) await saveQueues.current[task.id];
      await deleteAssessmentTask(supabase, assessment.id, tasks, task.id);
      const remaining = tasks.filter(row => row.id !== task.id).map((row, index) => ({ ...row, position: index + 1 }));
      setTasks(remaining);
      if (selectedId === task.id) setSelectedId(remaining[0]?.id ?? "");
      toast("Task deleted");
    } catch (reason) {
      setActionError(reason.message || "Could not delete the task.");
    } finally {
      setBusy(false);
    }
  }

  async function reorder(fromId, toId) {
    if (!fromId || fromId === toId || readOnly) return;
    const fromIndex = tasks.findIndex(task => task.id === fromId);
    const toIndex = tasks.findIndex(task => task.id === toId);
    if (fromIndex < 0 || toIndex < 0) return;
    const previous = tasks;
    const reordered = [...tasks];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    const positioned = reordered.map((task, index) => ({ ...task, position: index + 1 }));
    setTasks(positioned);
    setDraggedId("");
    setActionError("");
    try {
      await Promise.all(Object.values(saveQueues.current));
      await reorderAssessmentTasks(supabase, positioned);
    } catch (reason) {
      setTasks(previous);
      setActionError(reason.message || "Could not reorder tasks.");
    }
  }

  async function duplicateLockedAssessment() {
    setBusy(true);
    setActionError("");
    try {
      const copy = await duplicateAssessment(supabase, orgId, assessment.id);
      toast("Assessment duplicated");
      navigate(`/assessments/${copy.id}`);
    } catch (reason) {
      setActionError(reason.message || "Could not duplicate this assessment.");
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (readOnly || publishIssues.length) return;
    setBusy(true);
    setActionError("");
    try {
      await Promise.all(Object.values(saveQueues.current).map(queue => queue.catch(() => {})));
      const duration = Number(settings.duration_minutes);
      await updateAssessment(supabase, orgId, assessment.id, {
        ...settings,
        title: settings.title.trim(),
        duration_minutes: duration,
        passing_percentage: Number(settings.passing_percentage),
        max_attempts: Number(settings.max_attempts),
      });
      for (const task of tasks) await saveAssessmentTask(supabase, task);
      const updated = await setAssessmentStatus(supabase, orgId, assessment.id, "published");
      setAssessment(currentAssessment => ({
        ...currentAssessment, ...updated, ...settings, title: settings.title.trim(),
        duration_minutes: duration, passing_percentage: Number(settings.passing_percentage),
        max_attempts: Number(settings.max_attempts), status: "published",
      }));
      setPublishOpen(false);
      setSettingsState("Saved ✓");
      toast("Assessment published");
    } catch (reason) {
      setActionError(reason.message || "Could not publish the assessment.");
    } finally {
      setBusy(false);
    }
  }

  if (!validAssessmentId) return <div className="d-banner error" role="alert">
    Assessment ID is missing or invalid. <Link to="/assessments">Back to assessments</Link>
  </div>;
  if (!current) return <div className="d-card is-loading jobs-form-loading" role="status">Loading assessment…</div>;
  if (current.error) return <div className="d-banner error" role="alert">{current.error} <Link to="/assessments">Back to assessments</Link></div>;

  if (isNew) return <div className="assessment-create-page">
    <header className="d-head"><div><small>ASSESSMENTS</small><h1>New assessment</h1><p>Create a blank draft to edit manually.</p></div>
      <Link className="secondary-button" to="/assessments"><ArrowLeft size={16}/>Back to assessments</Link></header>
    <form className="d-card assessment-create-form" onSubmit={startDraft}>
      <label>Job<select required value={jobId} onChange={event => setJobId(event.target.value)}>
        <option value="">Choose a job…</option>{jobs.map(job => <option value={job.id} key={job.id}>{job.title}</option>)}
      </select></label>
      {!jobs.length && <p className="assessment-help">Create a job before adding an assessment.</p>}
      {actionError && <div className="d-banner error" role="alert">{actionError}</div>}
      <button className="primary-button" disabled={busy || !jobs.length}><Plus size={16}/>{busy ? "Creating…" : "Create draft"}</button>
    </form>
  </div>;

  if (!assessment || !settings) return <div className="d-card is-loading jobs-form-loading" role="status">Loading assessment…</div>;

  return <div className="assessment-editor-page">
    <header className="d-head">
      <div><small><Link to="/assessments">Assessments</Link> / Editor</small><h1>{assessment.title}</h1>
        <p>{assessment.job?.title ?? "Job assessment"} · {assessment.duration_minutes} minutes</p></div>
      <div className="header-actions">
        <span className={`status status-${STATUS_CLASS[assessment.status]}`}>{assessment.status}</span>
        <Link className="secondary-button" to={`/assessments/${assessment.id}/preview`}><Eye size={16}/>Preview as candidate</Link>
        {canWrite && !locked && assessment.status !== "published" &&
          <button className="primary-button" onClick={() => setPublishOpen(true)}><Send size={16}/>Publish</button>}
      </div>
    </header>
    {locked && <div className="d-banner assessment-lock-banner" role="status">
      <span>Candidates were invited, so content is locked.</span>
      {canWrite && <button className="secondary-button" disabled={busy} onClick={duplicateLockedAssessment}><Copy size={15}/>Duplicate</button>}
    </div>}
    {assessment.generated_by_ai && <div className="ai-review-notice">AI-generated. Review every task before publishing.</div>}
    {actionError && <div className="d-banner error" role="alert">{actionError}</div>}
    {!canWrite && <div className="d-banner" role="note">You have read-only access to this assessment.</div>}
    <div className="assessment-editor-layout">
      <aside className="d-card assessment-task-sidebar">
        <div className="assessment-section-heading"><div><h2>Tasks</h2><p>{tasks.length} total</p></div>
          {!readOnly && <div className="assessment-add-task"><select aria-label="New task type" value={addType} onChange={event => setAddType(event.target.value)}>
            {TASK_TYPES.map(type => <option value={type} key={type}>{type.replaceAll("_", " ")}</option>)}
          </select><button type="button" className="icon-button" disabled={busy} aria-label="Add task" onClick={addTask}><Plus size={18}/></button></div>}
        </div>
        {tasks.length ? <ol className="assessment-task-list">
          {tasks.map(task => <li key={task.id} draggable={!readOnly} onDragStart={() => setDraggedId(task.id)}
            onDragOver={event => event.preventDefault()} onDrop={() => reorder(draggedId, task.id)}
            className={`${selectedId === task.id ? "selected" : ""} ${draggedId === task.id ? "dragging" : ""}`}>
            {!readOnly && <span className="assessment-drag-handle" aria-label="Drag to reorder"><GripVertical size={16}/></span>}
            <button type="button" className="assessment-task-select" onClick={() => setSelectedId(task.id)}>
              <span className="assessment-task-number">{task.position}</span>
              <span className="assessment-task-summary"><strong>{task.title || "Untitled task"}</strong><small>{task.task_type.replaceAll("_", " ")} · {task.max_points} pts</small></span>
            </button>
          </li>)}
        </ol> : <p className="d-empty">Add a task to build this assessment.</p>}
      </aside>
      <main className="assessment-editor-main">
        <form className="d-card assessment-settings-card" onSubmit={saveSettings}>
          <div className="assessment-section-heading"><div><h2>Settings</h2><p>Assessment details and timing.</p></div>
            <span className="assessment-save-state" aria-live="polite">{settingsState}</span></div>
          <div className="assessment-form-grid">
            <label>Title<input required minLength="2" maxLength="160" value={settings.title} disabled={readOnly}
              onChange={event => updateSetting("title", event.target.value)}/></label>
            <label>Description<textarea rows="2" value={settings.description} disabled={readOnly}
              onChange={event => updateSetting("description", event.target.value)}/></label>
            <label className="assessment-grid-wide">Candidate instructions<textarea rows="4" value={settings.instructions} disabled={readOnly}
              onChange={event => updateSetting("instructions", event.target.value)}/></label>
            <label>Duration (minutes)<input type="number" min="5" max="480" value={settings.duration_minutes} disabled={readOnly}
              onChange={event => updateSetting("duration_minutes", event.target.value)}/></label>
            <label>Passing percentage<input type="number" min="0" max="100" step="0.5" value={settings.passing_percentage} disabled={readOnly}
              onChange={event => updateSetting("passing_percentage", event.target.value)}/></label>
            <label>Maximum attempts<input type="number" min="1" max="5" value={settings.max_attempts} disabled={readOnly}
              onChange={event => updateSetting("max_attempts", event.target.value)}/></label>
          </div>
          {canWrite && !locked && <button className="primary-button" type="submit" disabled={busy}>Save settings</button>}
        </form>
        {selectedTask ? <section className="d-card assessment-task-card">
          <TaskEditor task={selectedTask} jobSkills={jobSkills} readOnly={readOnly}
            saveState={saveStates[selectedTask.id] ?? ""}
            onChange={updateTask} onSave={saveTaskSection} onDelete={() => removeTask(selectedTask)}/>
        </section> : <div className="d-card d-empty">Choose a task to edit, or add your first task.</div>}
      </main>
    </div>
    {publishOpen && <div className="modal-backdrop assessment-dialog-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget && !busy) setPublishOpen(false);
    }}>
      <section className="assessment-publish-dialog" role="dialog" aria-modal="true" aria-labelledby="publish-assessment-title">
        <h2 id="publish-assessment-title">Publish assessment</h2>
        <p>Review the requirements before candidates can receive invitations.</p>
        <ul className="assessment-validation-list">
          {publishIssues.length ? publishIssues.map(issue => <li className="invalid" key={issue}>{issue}</li>)
            : <li className="valid">All publishing checks passed.</li>}
        </ul>
        {assessment.generated_by_ai && <div className="ai-review-notice">AI-generated. Review every task before publishing.</div>}
        <div className="assessment-dialog-actions">
          <button className="secondary-button" disabled={busy} onClick={() => setPublishOpen(false)}>Cancel</button>
          <button className="primary-button" disabled={busy || publishIssues.length > 0} onClick={publish}>{busy ? "Publishing…" : "Publish"}</button>
        </div>
      </section>
    </div>}
  </div>;
}
