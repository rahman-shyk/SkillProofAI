import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { useDashboard } from "../dashboard/dashboardContext";
import GenerateAssessmentModal from "../assessments/GenerateAssessmentModal";
import InviteWizard from "../invitations/InviteWizard";
import { getJob, getJobAssessments, getJobPipeline, setJobStatus } from "./jobsApi";

const WRITERS = ["owner", "admin", "recruiter"];
const STATUS_PILL = { open: "active", draft: "draft", paused: "paused", closed: "rejected" };
const PIPELINE_STAGES = ["applied", "invited", "in_progress", "submitted", "evaluated", "shortlisted", "interview", "offer", "hired", "rejected", "withdrawn"];
const STAGE_LABEL = {
  applied: "Applied", invited: "Invited", in_progress: "In progress", submitted: "Submitted", evaluated: "Evaluated",
  shortlisted: "Shortlisted", interview: "Interview", offer: "Offer", hired: "Hired", rejected: "Rejected", withdrawn: "Withdrawn",
};

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "Not set";
}

export default function JobDetailPage({ toast }) {
  const { jobId } = useParams();
  const { role } = useAuth();
  const { refresh: refreshDashboard } = useDashboard();
  const navigate = useNavigate();
  const canWrite = WRITERS.includes(role);
  const [tab, setTab] = useState("overview");
  const [reload, setReload] = useState(0);
  const [loadResult, setLoadResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const requestKey = `${jobId}:${reload}`;
  const current = loadResult?.key === requestKey ? loadResult : null;

  useEffect(() => {
    let active = true;
    Promise.all([getJob(supabase, jobId), getJobAssessments(supabase, jobId), getJobPipeline(supabase, jobId)])
      .then(([job, assessments, pipeline]) => {
        if (active) setLoadResult({ key: requestKey, job, assessments, pipeline, error: job ? "" : "This job could not be found." });
      })
      .catch(error => {
        if (active) setLoadResult({ key: requestKey, error: error.message || "Could not load this job." });
      });
    return () => { active = false; };
  }, [jobId, requestKey]);

  async function updateStatus(status) {
    setBusy(true);
    setActionError("");
    try {
      await setJobStatus(supabase, current.job.organization_id, jobId, status);
      setReload(value => value + 1);
      toast(status === "open" ? "Job published" : `Job ${status}`);
    } catch (error) {
      setActionError(error.message || "Could not update this job.");
    } finally {
      setBusy(false);
    }
  }

  if (!current) return <div className="is-loading jobs-form-loading"><p>Loading job…</p></div>;
  if (current.error) return <div className="d-banner error" role="alert">{current.error} <Link to="/jobs">Back to jobs</Link></div>;
  const { job, assessments, pipeline } = current;
  const stageCounts = Object.fromEntries(pipeline.stages.map(row => [row.stage, row.applications]));

  return <div className="job-detail-page">
    <header className="d-head">
      <div><small><Link to="/jobs">Jobs</Link> / Job details</small><h1>{job.title}</h1>
        <p>{job.department || "No department"} · {job.work_mode} · {job.location || "Location not specified"}</p></div>
      <div className="header-actions">
        <span className={`status status-${STATUS_PILL[job.status]}`}>{job.status}</span>
        {canWrite && <>
          <Link className="secondary-button" to={`/jobs/${job.id}/edit`}>Edit job</Link>
          {job.status === "open"
            ? <button className="secondary-button" disabled={busy} onClick={() => updateStatus("paused")}>Pause</button>
            : <button className="primary-button" disabled={busy} onClick={() => updateStatus("open")}>Publish</button>}
          {job.status !== "closed" && <button className="secondary-button" disabled={busy} onClick={() => updateStatus("closed")}>Close</button>}
        </>}
      </div>
    </header>
    {actionError && <div className="d-banner error" role="alert">{actionError}</div>}
    <nav className="job-detail-tabs" role="tablist" aria-label="Job details">
      {[["overview", "Overview"], ["assessments", "Assessments"], ["pipeline", "Pipeline"]].map(([value, label]) =>
        <button key={value} role="tab" aria-selected={tab === value} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{label}</button>)}
    </nav>

    {tab === "overview" && <div className="job-overview-grid">
      <section className="d-card job-overview-card">
        <h2>Job details</h2>
        <dl className="job-facts">
          <div><dt>Employment type</dt><dd>{job.employment_type.replace("_", " ")}</dd></div>
          <div><dt>Experience level</dt><dd>{job.experience_level}</dd></div>
          <div><dt>Work mode</dt><dd>{job.work_mode}</dd></div>
          <div><dt>Openings</dt><dd>{job.openings}</dd></div>
          <div><dt>Closing date</dt><dd>{formatDate(job.closes_at)}</dd></div>
          <div><dt>Published</dt><dd>{formatDate(job.published_at)}</dd></div>
        </dl>
        <h3>Description</h3>
        <p className="job-description">{job.description || "No job description has been added."}</p>
      </section>
      <section className="d-card job-overview-card">
        <h2>Skills &amp; benchmarks</h2>
        {job.job_skills.length ? <ul className="job-detail-skills">
          {job.job_skills.map(row => <li key={row.skill_id}>
            <div><strong>{row.skills?.name ?? "Skill"}</strong><span>{row.skills?.category ?? "other"} · Importance {row.importance}{row.is_required ? " · Required" : " · Optional"}</span></div>
            <b>{Number(row.target_score)}<small> target</small></b>
          </li>)}
        </ul> : <p className="d-empty">No skills added to this job.</p>}
      </section>
    </div>}

    {tab === "assessments" && <section className="d-card job-assessments">
      <div className="job-section-heading"><div><h2>Assessments</h2><p>Assessments attached to this job.</p></div>
        {canWrite && <div className="header-actions">
          <button className="secondary-button" onClick={() => setGeneratorOpen(true)}>Generate with AI</button>
          <button className="primary-button" onClick={() => navigate(`/assessments/new?jobId=${job.id}`)}>Create manually</button>
        </div>}
      </div>
      {assessments.length ? <div className="job-assessment-list">{assessments.map(assessment =>
        <Link key={assessment.id} to={`/assessments/${assessment.id}`} className="job-assessment-item">
          <div><strong>{assessment.title}</strong><small>Created {formatDate(assessment.created_at)}</small></div>
          <span className={`status status-${assessment.status === "published" ? "active" : assessment.status === "draft" ? "draft" : "rejected"}`}>{assessment.status}</span>
        </Link>)}</div> : <p className="d-empty">No assessments yet. Create one to assess candidates for this role.</p>}
    </section>}

    {tab === "pipeline" && <div className="job-pipeline">
      <section className="d-card"><h2>Applications by stage</h2><div className="pipeline-counts">
        {PIPELINE_STAGES.map(stage => <div key={stage}><span>{STAGE_LABEL[stage]}</span><strong>{stageCounts[stage] ?? 0}</strong></div>)}
      </div></section>
      <section className="d-card"><div className="job-section-heading"><h2>Recent applications</h2>
        {canWrite && <button className="primary-button" onClick={() => setInviteOpen(true)}>Invite candidates</button>}
      </div>
        {pipeline.applications.length ? <div className="job-applications-list">{pipeline.applications.map(application =>
          <Link key={application.application_id} to={`/reports/${application.application_id}`} className="job-application-item">
            <div><strong>{application.full_name}</strong><small>{application.email} · {formatDate(application.stage_changed_at)}</small></div>
            <span className="status status-pending">{STAGE_LABEL[application.stage] ?? application.stage}</span>
          </Link>)}</div> : <p className="d-empty">No applications for this job yet.</p>}
      </section>
    </div>}
    {generatorOpen && <GenerateAssessmentModal job={job} close={() => setGeneratorOpen(false)} toast={toast} />}
    {inviteOpen && <InviteWizard orgId={job.organization_id} initialJobId={job.id}
      close={() => setInviteOpen(false)} onComplete={() => { setReload(value => value + 1); refreshDashboard(); }} toast={toast}/>}
  </div>;
}
