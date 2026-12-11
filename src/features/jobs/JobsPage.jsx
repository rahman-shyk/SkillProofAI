import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BriefcaseBusiness, ChevronLeft, ChevronRight, MoreHorizontal, Plus, Search } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { JOB_PAGE_SIZE, listJobCounts, listJobs, setJobStatus, softDeleteJob } from "./jobsApi";

const TABS = [
  ["all", "All"], ["open", "Open"], ["draft", "Draft"], ["paused", "Paused"], ["closed", "Closed"],
];
const WRITERS = ["owner", "admin", "recruiter"];
const STATUS_PILL = { open: "active", draft: "draft", paused: "paused", closed: "rejected" };

function applicationCount(job) {
  return job.applications?.[0]?.count ?? 0;
}

export default function JobsPage({ toast }) {
  const { org, role } = useAuth();
  const navigate = useNavigate();
  const canWrite = WRITERS.includes(role);
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const requestKey = `${org?.id || ""}:${status}:${search}:${page}:${reload}`;
  const current = result?.key === requestKey ? result : null;

  useEffect(() => {
    if (!org?.id) return;
    let active = true;
    Promise.all([
      listJobs(supabase, org.id, { status: status === "all" ? undefined : status, search, page }),
      listJobCounts(supabase, org.id),
    ]).then(([jobsResult, counts]) => {
      if (active) setResult({ key: requestKey, jobs: jobsResult.jobs, count: jobsResult.count, counts });
    }).catch(error => {
      if (active) setResult({ key: requestKey, error: error.message || "Could not load jobs." });
    });
    return () => { active = false; };
  }, [org?.id, status, search, page, reload, requestKey]);

  useEffect(() => {
    if (!deleteTarget) return undefined;
    const handleKeyDown = event => {
      if (event.key === "Escape") setDeleteTarget(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deleteTarget]);

  async function changeStatus(job, nextStatus) {
    setBusyId(job.id);
    setActionError("");
    try {
      await setJobStatus(supabase, org.id, job.id, nextStatus);
      setReload(value => value + 1);
      toast(nextStatus === "open" ? "Job published" : `Job ${nextStatus}`);
    } catch (error) {
      setActionError(error.message || "Could not update this job.");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteJob() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setActionError("");
    try {
      await softDeleteJob(supabase, org.id, deleteTarget.id);
      setDeleteTarget(null);
      setPage(value => Math.min(value, Math.max(1, Math.ceil(((current?.count ?? 1) - 1) / JOB_PAGE_SIZE))));
      setReload(value => value + 1);
      toast("Job deleted");
    } catch (error) {
      setActionError(error.message || "Could not delete this job.");
    } finally {
      setBusyId(null);
    }
  }

  const rows = current?.jobs ?? [];
  const total = current?.count ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / JOB_PAGE_SIZE));

  return <div className={current ? "" : "is-loading"}>
    <header className="d-head">
      <div><small>{org?.name ?? "Workspace"}</small><h1>Jobs</h1><p>Manage job openings, skills, and candidate benchmarks.</p></div>
      {canWrite && <button className="primary-button" onClick={() => navigate("/jobs/new")}><Plus size={17} />Create job</button>}
    </header>
    <div className="jobs-tabs" role="tablist" aria-label="Filter jobs by status">
      {TABS.map(([value, label]) => <button key={value} role="tab" aria-selected={status === value}
        className={status === value ? "active" : ""} onClick={() => { setStatus(value); setPage(1); }}>
        {label}<span>{current?.counts?.[value] ?? "—"}</span>
      </button>)}
    </div>
    <div className="jobs-toolbar">
      <label className="search-input"><Search size={16} /><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search jobs by title…" /></label>
      <span>{total} {total === 1 ? "job" : "jobs"}</span>
    </div>
    {actionError && <div className="d-banner error" role="alert">{actionError}</div>}
    {current?.error && <div className="d-banner error" role="alert">Couldn’t load jobs: {current.error}</div>}
    {current && !current.error && rows.length === 0 && (
      <section className="d-card d-empty jobs-empty">
        <BriefcaseBusiness size={26} />
        <h2>{search || status !== "all" ? "No jobs match these filters" : "Create your first job"}</h2>
        <p>{search || status !== "all" ? "Try another search or status filter." : "Create a job to start collecting applications."}</p>
        {canWrite && !search && status === "all" && <button className="primary-button" onClick={() => navigate("/jobs/new")}><Plus size={16} />Create job</button>}
      </section>
    )}
    {rows.length > 0 && <article className="panel jobs-panel">
      <div className="table-wrap"><table className="jobs-table">
        <thead><tr><th>Job</th><th>Work mode &amp; location</th><th>Skills</th><th>Applicants</th><th>Published assessments</th><th>Status</th>{canWrite && <th><span className="sr-only">Actions</span></th>}</tr></thead>
        <tbody>{rows.map(job => {
          const skills = (job.job_skills ?? []).map(row => row.skills?.name).filter(Boolean);
          const publishedAssessments = (job.assessments ?? []).filter(assessment => assessment.status === "published").length;
          return <tr key={job.id}>
            <td><Link className="job-title-link" to={`/jobs/${job.id}`}><strong>{job.title}</strong><small>{job.department || "No department"}</small></Link></td>
            <td><strong>{job.work_mode.replace("_", " ")}</strong><small>{job.location || "Location not specified"}</small></td>
            <td><div className="skill-list">{skills.length ? skills.slice(0, 3).map(name => <span key={name}>{name}</span>) : <small>No skills</small>}{skills.length > 3 && <span>+{skills.length - 3}</span>}</div></td>
            <td>{applicationCount(job)}</td>
            <td>{publishedAssessments}</td>
            <td><span className={`status status-${STATUS_PILL[job.status]}`}>{job.status}</span></td>
            {canWrite && <td><details className="job-actions">
              <summary aria-label={`Actions for ${job.title}`}><MoreHorizontal size={18} /></summary>
              <div className="job-action-menu">
                <button onClick={() => navigate(`/jobs/${job.id}/edit`)}>Edit</button>
                {job.status !== "open" && <button disabled={busyId === job.id} onClick={() => changeStatus(job, "open")}>Publish</button>}
                {job.status === "open" && <button disabled={busyId === job.id} onClick={() => changeStatus(job, "paused")}>Pause</button>}
                {job.status !== "closed" && <button disabled={busyId === job.id} onClick={() => changeStatus(job, "closed")}>Close</button>}
                <button className="danger-action" disabled={busyId === job.id} onClick={() => setDeleteTarget(job)}>Delete</button>
              </div>
            </details></td>}
          </tr>;
        })}</tbody>
      </table></div>
      <footer className="jobs-pagination"><span>Showing {(page - 1) * JOB_PAGE_SIZE + 1}–{Math.min(page * JOB_PAGE_SIZE, total)} of {total}</span>
        <div><button aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={16} /></button>
          <span>Page {page} of {pageCount}</span>
          <button aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage(value => value + 1)}><ChevronRight size={16} /></button></div>
      </footer>
    </article>}
    {deleteTarget && <div className="modal-backdrop job-confirm-backdrop">
      <section className="job-confirm" role="dialog" aria-modal="true" aria-labelledby="delete-job-heading">
        <h2 id="delete-job-heading">Delete {deleteTarget.title}?</h2>
        <p>This job will be removed from the active jobs list. It has {applicationCount(deleteTarget)} {applicationCount(deleteTarget) === 1 ? "applicant" : "applicants"}; existing application records will be preserved.</p>
        {actionError && <div className="d-banner error" role="alert">{actionError}</div>}
        <div><button className="secondary-button" autoFocus onClick={() => setDeleteTarget(null)}>Cancel</button>
          <button className="primary-button danger-button" disabled={busyId === deleteTarget.id} onClick={deleteJob}>{busyId === deleteTarget.id ? "Deleting…" : "Delete job"}</button></div>
      </section>
    </div>}
  </div>;
}
