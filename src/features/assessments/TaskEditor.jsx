import { Plus, Trash2 } from "lucide-react";
import CheckEditor from "./CheckEditor";

const TASK_TYPES = ["coding", "frontend_build", "multiple_choice", "short_answer", "file_upload"];
const newOption = () => ({ id: `option-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: "" });

function saveOnLeave(event, section, task, onSave, readOnly) {
  if (readOnly || event.currentTarget.contains(event.relatedTarget)) return;
  onSave(task, section);
}

export default function TaskEditor({ task, jobSkills, onChange, onSave, onDelete, readOnly, saveState }) {
  const change = updates => onChange({ ...task, ...updates });
  const rubric = task.task_rubric_criteria;
  const rubricPoints = rubric.reduce((sum, row) => sum + Number(row.max_points || 0), 0);
  const checkPoints = task.task_checks.reduce((sum, row) => sum + Number(row.points || 0), 0);

  function changeType(task_type) {
    if (task_type === task.task_type) return;
    if (!window.confirm("Changing the task type resets its automated checks. Continue?")) return;
    const options = task_type === "multiple_choice"
      ? ["a", "b", "c"].map(id => ({ id, text: "" }))
      : [];
    change({
      task_type,
      options,
      correct_option_id: task_type === "multiple_choice" ? options[0].id : "",
      task_checks: [],
    });
  }

  function updateRubric(id, updates) {
    change({ task_rubric_criteria: rubric.map(row => row.local_id === id ? { ...row, ...updates } : row) });
  }

  return <div className={`assessment-task-editor ${readOnly ? "is-readonly" : ""}`}>
    <div className="assessment-task-editor-heading">
      <div><small>TASK {task.position}</small><h2>{task.title || "Untitled task"}</h2></div>
      <span className="assessment-save-state" aria-live="polite">{saveState}</span>
    </div>
    <section className="assessment-editor-section" onBlur={event => saveOnLeave(event, "basics", task, onSave, readOnly)}>
      <h3>Task details</h3>
      <div className="assessment-form-grid">
        <label>Title<input value={task.title} disabled={readOnly} onChange={event => change({ title: event.target.value })}/></label>
        <label>Task type<select value={task.task_type} disabled={readOnly} onChange={event => changeType(event.target.value)}>
          {TASK_TYPES.map(type => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}
        </select></label>
        <label className="assessment-grid-wide">Prompt<textarea rows="6" value={task.prompt} disabled={readOnly} onChange={event => change({ prompt: event.target.value })}/></label>
        <label>Maximum points<input type="number" min="1" step="0.5" value={task.max_points} disabled={readOnly}
          onChange={event => change({ max_points: event.target.value })}/></label>
        {["coding", "frontend_build"].includes(task.task_type) && <>
          <label>Language<input value={task.language ?? ""} disabled={readOnly} placeholder="e.g. javascript"
            onChange={event => change({ language: event.target.value })}/></label>
          <label className="assessment-grid-wide">Starter code<textarea rows="7" className="assessment-code" value={task.starter_code ?? ""} disabled={readOnly}
            onChange={event => change({ starter_code: event.target.value })}/></label>
        </>}
      </div>
    </section>

    {task.task_type === "multiple_choice" && <section className="assessment-editor-section" onBlur={event => saveOnLeave(event, "options", task, onSave, readOnly)}>
      <h3>Answer options</h3><p className="assessment-help">Select the correct answer. The answer key is hidden from candidates.</p>
      <div className="assessment-options">
        {(task.options ?? []).map(option => <div className="assessment-option-row" key={option.id}>
          <input type="radio" name={`correct-${task.id}`} aria-label={`Mark ${option.id} as correct`}
            checked={task.correct_option_id === option.id} disabled={readOnly}
            onChange={() => change({ correct_option_id: option.id })}/>
          <input aria-label={`Option ${option.id}`} value={option.text} disabled={readOnly}
            onChange={event => change({ options: task.options.map(row => row.id === option.id ? { ...row, text: event.target.value } : row) })}/>
          {!readOnly && <button type="button" className="icon-button" aria-label={`Remove option ${option.id}`}
            onClick={() => change({
              options: task.options.filter(row => row.id !== option.id),
              correct_option_id: task.correct_option_id === option.id ? "" : task.correct_option_id,
            })}><Trash2 size={15}/></button>}
        </div>)}
      </div>
      {!readOnly && <button type="button" className="text-button" onClick={() => change({ options: [...(task.options ?? []), newOption()] })}>
        <Plus size={15}/>Add option
      </button>}
    </section>}

    {task.task_type !== "multiple_choice" && <section className="assessment-editor-section" onBlur={event => saveOnLeave(event, "checks", task, onSave, readOnly)}>
      <div className="assessment-section-heading"><div><h3>Automated checks</h3><p className="assessment-help">Objective checks evaluate candidate responses.</p></div></div>
      <CheckEditor checks={task.task_checks} readOnly={readOnly}
        onChange={task_checks => change({ task_checks })}/>
    </section>}

    <section className="assessment-editor-section" onBlur={event => saveOnLeave(event, "rubric", task, onSave, readOnly)}>
      <div className="assessment-section-heading"><div><h3>Rubric</h3><p className="assessment-help">Criteria used for human and AI-assisted review.</p></div></div>
      <div className="assessment-rubric-list">
        {rubric.map(criterion => <article className="assessment-rubric-row" key={criterion.local_id}>
          <label>Criterion<input value={criterion.name} disabled={readOnly}
            onChange={event => updateRubric(criterion.local_id, { name: event.target.value })}/></label>
          <label>Description<textarea rows="2" value={criterion.description} disabled={readOnly}
            onChange={event => updateRubric(criterion.local_id, { description: event.target.value })}/></label>
          <label>Points<input type="number" min="0.5" step="0.5" value={criterion.max_points} disabled={readOnly}
            onChange={event => updateRubric(criterion.local_id, { max_points: event.target.value })}/></label>
          {!readOnly && <button type="button" className="icon-button" aria-label={`Remove ${criterion.name || "criterion"}`}
            onClick={() => change({ task_rubric_criteria: rubric.filter(row => row.local_id !== criterion.local_id) })}><Trash2 size={15}/></button>}
        </article>)}
      </div>
      {!readOnly && <button type="button" className="secondary-button" onClick={() => change({
        task_rubric_criteria: [...rubric, { local_id: crypto.randomUUID(), name: "", description: "", max_points: 1 }],
      })}><Plus size={15}/>Add criterion</button>}
    </section>

    <section className="assessment-editor-section" onBlur={event => saveOnLeave(event, "skills", task, onSave, readOnly)}>
      <h3>Skills assessed</h3>
      {jobSkills.length ? <div className="assessment-skill-options">{jobSkills.map(skill => <label key={skill.id}>
        <input type="checkbox" checked={task.skill_ids.includes(skill.id)} disabled={readOnly}
          onChange={event => change({
            skill_ids: event.target.checked ? [...task.skill_ids, skill.id] : task.skill_ids.filter(id => id !== skill.id),
          })}/>{skill.name}
      </label>)}</div> : <p className="assessment-help">This job has no skills attached.</p>}
    </section>

    <div className="assessment-task-footer">
      <p>Rubric {rubricPoints}/{task.max_points} pts, checks {checkPoints} pts</p>
      {!readOnly && <button type="button" className="text-button danger-text" onClick={onDelete}><Trash2 size={15}/>Delete task</button>}
    </div>
  </div>;
}
