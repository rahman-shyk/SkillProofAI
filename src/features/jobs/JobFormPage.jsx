import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Plus, Search, X } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { createSkill, getJob, listSkills, saveJob } from "./jobsApi";

const CATEGORIES = ["language", "frontend", "backend", "database", "tooling", "testing", "practice", "other"];
const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "internship"];
const EXPERIENCE_LEVELS = ["intern", "entry", "junior", "mid", "senior"];
const WORK_MODES = ["onsite", "hybrid", "remote"];
const DEFAULT_VALUES = {
  title: "", department: "", employment_type: "full_time", experience_level: "junior", work_mode: "onsite",
  location: "", description: "", openings: "1", closes_at: "", id: undefined,
};

function mapJob(job) {
  return {
    id: job.id, title: job.title, department: job.department ?? "", employment_type: job.employment_type,
    experience_level: job.experience_level, work_mode: job.work_mode, location: job.location ?? "",
    description: job.description ?? "", openings: String(job.openings), closes_at: job.closes_at?.slice(0, 10) ?? "",
  };
}

function mapJobSkills(job) {
  return (job.job_skills ?? []).map(row => ({
    skill_id: row.skill_id, name: row.skills?.name ?? "Skill", category: row.skills?.category ?? "other",
    importance: row.importance, target_score: Number(row.target_score), is_required: row.is_required,
  }));
}

export default function JobFormPage({ toast }) {
  const { jobId } = useParams();
  const { org } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState(DEFAULT_VALUES);
  const [catalog, setCatalog] = useState([]);
  const [skillRows, setSkillRows] = useState([]);
  const [skillSearch, setSkillSearch] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const [customSkill, setCustomSkill] = useState({ name: "", category: "other" });
  const [customError, setCustomError] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadResult, setLoadResult] = useState(null);
  const loadKey = `${org?.id ?? ""}:${jobId ?? "new"}`;
  const loaded = loadResult?.key === loadKey;

  useEffect(() => {
    if (!org?.id) return;
    let active = true;
    Promise.all([listSkills(supabase, org.id), jobId ? getJob(supabase, jobId) : Promise.resolve(null)])
      .then(([skills, job]) => {
        if (!active) return;
        setCatalog(skills);
        if (job) {
          setValues(mapJob(job));
          setSkillRows(mapJobSkills(job));
        } else if (jobId) {
          setLoadResult({ key: loadKey, job: null, error: "This job could not be found." });
          return;
        } else {
          setValues(DEFAULT_VALUES);
          setSkillRows([]);
        }
        setLoadResult({ key: loadKey, job, error: "" });
      })
      .catch(error => {
        if (active) setLoadResult({ key: loadKey, error: error.message || "Could not load the job form." });
      });
    return () => { active = false; };
  }, [org?.id, jobId, loadKey]);

  const selectedIds = useMemo(() => new Set(skillRows.map(row => row.skill_id)), [skillRows]);
  const visibleSkills = useMemo(() => {
    const query = skillSearch.trim().toLowerCase();
    return catalog.filter(skill => !query || skill.name.toLowerCase().includes(query)).slice(0, 30);
  }, [catalog, skillSearch]);

  function updateValue(event) {
    const { name, value } = event.target;
    setValues(current => ({ ...current, [name]: value }));
  }

  function addSkill(skill) {
    if (selectedIds.has(skill.id)) return;
    setSkillRows(current => [...current, {
      skill_id: skill.id, name: skill.name, category: skill.category, importance: 3, target_score: 70, is_required: true,
    }]);
  }

  function updateSkill(skillId, changes) {
    setSkillRows(current => current.map(row => row.skill_id === skillId ? { ...row, ...changes } : row));
  }

  async function submit(event, status) {
    event.preventDefault();
    setFormError("");
    const title = values.title.trim();
    if (title.length < 2 || title.length > 160) { setFormError("Job title must be between 2 and 160 characters."); return; }
    if (!Number.isInteger(Number(values.openings)) || Number(values.openings) < 1 || Number(values.openings) > 32767) { setFormError("Openings must be a whole number between 1 and 32,767."); return; }
    if (values.closes_at && values.closes_at < new Date().toISOString().slice(0, 10)) { setFormError("Closing date cannot be in the past."); return; }
    if (status === "open" && skillRows.length === 0) { setFormError("Add at least one skill before publishing."); return; }
    const closesAt = values.closes_at ? new Date(`${values.closes_at}T23:59:59`).toISOString() : null;
    setBusy(true);
    try {
      const saved = await saveJob(supabase, org.id, {
        ...values, title, department: values.department.trim() || null, location: values.location.trim() || null,
        openings: Number(values.openings), closes_at: closesAt, status,
      }, skillRows);
      toast(status === "open" ? "Job published" : "Draft saved");
      navigate(`/jobs/${saved.id}`);
    } catch (error) {
      if (error.jobId) setValues(current => ({ ...current, id: error.jobId }));
      setFormError(error.message || "Could not save this job.");
    } finally {
      setBusy(false);
    }
  }

  async function addCustomSkill() {
    setCustomError("");
    if (!customSkill.name.trim()) { setCustomError("Enter a skill name."); return; }
    setBusy(true);
    try {
      const skill = await createSkill(supabase, org.id, customSkill);
      setCatalog(current => current.some(item => item.id === skill.id) ? current : [...current, skill].sort((a, b) => a.name.localeCompare(b.name)));
      addSkill(skill);
      setCustomSkill({ name: "", category: "other" });
      setCustomOpen(false);
    } catch (error) {
      setCustomError(error.message || "Could not add this skill.");
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return <div className="is-loading jobs-form-loading"><p>Loading job details…</p></div>;
  if (loadResult.error) return <div className="d-banner error" role="alert">{loadResult.error} <Link to="/jobs">Back to jobs</Link></div>;

  return <div className={busy ? "is-loading job-form-page" : "job-form-page"}>
    <header className="d-head">
      <div><small><Link to="/jobs">Jobs</Link> / {jobId ? "Edit" : "New job"}</small><h1>{jobId ? "Edit job" : "Create a job"}</h1><p>Define the role and the skills you’ll use as candidate benchmarks.</p></div>
      <Link className="secondary-button" to={jobId ? `/jobs/${jobId}` : "/jobs"}>Cancel</Link>
    </header>
    <form className="job-form" onSubmit={event => submit(event, "draft")}>
      <section className="d-card job-form-section">
        <h2>Basics</h2>
        <div className="form-grid">
          <label>Job title<input name="title" value={values.title} onChange={updateValue} required minLength={2} maxLength={160} /></label>
          <label>Department<input name="department" value={values.department} onChange={updateValue} /></label>
          <label>Employment type<select name="employment_type" value={values.employment_type} onChange={updateValue}>{EMPLOYMENT_TYPES.map(value => <option key={value} value={value}>{value.replace("_", " ")}</option>)}</select></label>
          <label>Experience level<select name="experience_level" value={values.experience_level} onChange={updateValue}>{EXPERIENCE_LEVELS.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
          <label>Work mode<select name="work_mode" value={values.work_mode} onChange={updateValue}>{WORK_MODES.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
          <label>Location<input name="location" value={values.location} onChange={updateValue} placeholder="City, region, or remote" /></label>
        </div>
      </section>
      <section className="d-card job-form-section">
        <h2>Details</h2>
        <label className="job-description-label">Description<textarea name="description" rows={6} value={values.description} onChange={updateValue} placeholder="Describe the role, responsibilities, and qualifications." /></label>
        <div className="form-grid job-details-grid">
          <label>Openings<input name="openings" type="number" min="1" max="32767" step="1" required value={values.openings} onChange={updateValue} /></label>
          <label>Closing date<input name="closes_at" type="date" value={values.closes_at} onChange={updateValue} min={new Date().toISOString().slice(0, 10)} /></label>
        </div>
      </section>
      <section className="d-card job-form-section">
        <div className="job-section-heading"><div><h2>Skills</h2><p>Set the benchmark candidates should reach for each skill.</p></div><button type="button" className="secondary-button" onClick={() => { setCustomOpen(value => !value); setCustomError(""); }}><Plus size={16} />Add custom skill</button></div>
        <label className="search-input job-skill-search"><Search size={16} /><input value={skillSearch} onChange={event => setSkillSearch(event.target.value)} placeholder="Search skills…" /></label>
        <div className="skill-picker-results" aria-label="Available skills">
          {visibleSkills.map(skill => <label key={skill.id}><input type="checkbox" checked={selectedIds.has(skill.id)} onChange={() => selectedIds.has(skill.id)
            ? setSkillRows(current => current.filter(row => row.skill_id !== skill.id)) : addSkill(skill)} /><span>{skill.name}</span><small>{skill.category}</small></label>)}
          {!visibleSkills.length && <p className="d-empty">No matching skills. Add a custom skill if you can’t find it.</p>}
        </div>
        {customOpen && <div className="custom-skill-form">
          <label>Skill name<input required maxLength={80} value={customSkill.name} onChange={event => setCustomSkill(current => ({ ...current, name: event.target.value }))}
            onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); addCustomSkill(); } }} /></label>
          <label>Category<select value={customSkill.category} onChange={event => setCustomSkill(current => ({ ...current, category: event.target.value }))}>{CATEGORIES.map(category => <option key={category}>{category}</option>)}</select></label>
          <button type="button" className="primary-button" disabled={busy} onClick={addCustomSkill}>{busy ? "Adding…" : "Add skill"}</button>
          {customError && <div className="d-banner error" role="alert">{customError}</div>}
        </div>}
        <div className="selected-skills">
          {skillRows.map(row => <article className="selected-skill-row" key={row.skill_id}>
            <div className="selected-skill-title"><div><strong>{row.name}</strong><small>{row.category}</small></div><button type="button" aria-label={`Remove ${row.name}`} onClick={() => setSkillRows(current => current.filter(skill => skill.skill_id !== row.skill_id))}><X size={17} /></button></div>
            <div className="importance-control"><span>Importance</span><div role="group" aria-label={`${row.name} importance`}>
              {[1, 2, 3, 4, 5].map(level => <button type="button" key={level} aria-pressed={row.importance === level}
                className={row.importance === level ? "selected" : ""} onClick={() => updateSkill(row.skill_id, { importance: level })}>{level}</button>)}
            </div></div>
            <label className="target-control">Target score <strong>{row.target_score}</strong>
              <input aria-label={`${row.name} target score`} type="range" min="0" max="100" value={row.target_score}
                onChange={event => updateSkill(row.skill_id, { target_score: Number(event.target.value) })} />
              <small>Score a good candidate should reach</small>
            </label>
            <label className="required-toggle"><input type="checkbox" checked={row.is_required} onChange={event => updateSkill(row.skill_id, { is_required: event.target.checked })} />Required</label>
          </article>)}
          {!skillRows.length && <p className="d-empty">No skills selected. Add at least one skill to publish this job; drafts can be saved without skills.</p>}
        </div>
      </section>
      {formError && <div className="d-banner error" role="alert">{formError}</div>}
      <div className="job-form-actions">
        <button type="submit" className="secondary-button" disabled={busy}>{busy ? "Saving…" : "Save draft"}</button>
        <button type="button" className="primary-button" disabled={busy} onClick={event => submit(event, "open")}>{busy ? "Saving…" : "Publish"}</button>
      </div>
    </form>
  </div>;
}
