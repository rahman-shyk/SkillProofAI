import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Archive, BriefcaseBusiness, Edit3, Eye, Pause, Play, Plus, Trash2 } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { EmptyState, PageHeader, RowMenu, SearchInput, StatusTabs } from "../../components/ui";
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

  return <div className="ui-page">
    <PageHeader eyebrow={org?.name ?? "Workspace"} title="Jobs" description="Manage job openings, skills, and candidate benchmarks."
      actions={canWrite && <button className="primary-button" onClick={() => navigate("/jobs/new")}><Plus size={17}/>Create job</button>}/>
    <StatusTabs tabs={TABS.map(([key, label]) => ({ key, label, count: current?.counts?.[key] ?? "—" }))}
      value={status} onChange={value => { setStatus(value); setPage(1); }}/>
    <div className="ui-toolbar">
      <SearchInput value={search} onChange={value => { setSearch(value); setPage(1); }} placeholder="Search jobs by title…"/>
      <span className="ui-count">{total} {total === 1 ? "job" : "jobs"}</span>
    </div>
    {actionError && <div className="d-banner error" role="alert">{actionError}</div>}
    {current?.error && <div className="d-banner error" role="alert">Couldn’t load jobs: {current.error}</div>}
    {!current && <div className="ui-card is-loading" role="status">Loading jobs…</div>}
    {current && !current.error && rows.length === 0 && <section className="ui-card">
      <EmptyState
        icon={BriefcaseBusiness}
        title={search || status !== "all" ? "No jobs match these filters" : "Create your first job"}
        description={search || status !== "all" ? "Try another search or status filter." : "Create a job to start collecting applications."}
        action={canWrite && !search && status === "all" ? { label: "Create job", icon: Plus, onClick: () => navigate("/jobs/new") } : undefined}
      />
    </section>}
    {rows.length > 0 && <section className="ui-card">
      <div className="ui-table-wrap"><table className="ui-table">
        <thead><tr><th>Job</th><th>Work mode &amp; location</th><th>Skills</th><th>Pipeline</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{rows.map(job => {
          const skills = (job.job_skills ?? []).map(row => row.skills?.name).filter(Boolean);
          const publishedAssessments = (job.assessments ?? []).filter(assessment => assessment.status === "published").length;
          return <tr key={job.id}>
            <td><Link className="ui-cell ui-cell-link" to={`/jobs/${job.id}`}><strong>{job.title}</strong><small>{job.department || "No department"}</small></Link></td>
            <td><div className="ui-cell"><strong>{job.work_mode.replace("_", " ")}</strong><small>{job.location || "Location not specified"}</small></div></td>
            <td><div className="ui-skill-list">{skills.length ? skills.slice(0, 3).map(name => <span key={name}>{name}</span>) : <small>No skills</small>}{skills.length > 3 && <span>+{skills.length - 3}</span>}</div></td>
            <td><div className="ui-cell"><strong>{applicationCount(job)} applicants</strong><small>{publishedAssessments} published assessments</small></div></td>
            <td><span className={`status status-${STATUS_PILL[job.status]}`}>{job.status}</span></td>
            <td className="ui-end"><RowMenu label={`Actions for ${job.title}`} items={canWrite ? [
              { label: "View job", icon: Eye, onClick: () => navigate(`/jobs/${job.id}`) },
              { label: "Edit", icon: Edit3, onClick: () => navigate(`/jobs/${job.id}/edit`) },
              ...(job.status !== "open" ? [{ label: "Publish", icon: Play, disabled: busyId === job.id, onClick: () => changeStatus(job, "open") }] : []),
              ...(job.status === "open" ? [{ label: "Pause", icon: Pause, disabled: busyId === job.id, onClick: () => changeStatus(job, "paused") }] : []),
              ...(job.status !== "closed" ? [{ label: "Close", icon: Archive, disabled: busyId === job.id, onClick: () => changeStatus(job, "closed") }] : []),
              { label: "Delete", icon: Trash2, danger: true, disabled: busyId === job.id, onClick: () => setDeleteTarget(job) },
            ] : [{ label: "View job", icon: Eye, onClick: () => navigate(`/jobs/${job.id}`) }]}/></td>
          </tr>;
        })}</tbody>
      </table></div>
      <footer className="ui-pager"><span>Showing {(page - 1) * JOB_PAGE_SIZE + 1}–{Math.min(page * JOB_PAGE_SIZE, total)} of {total}</span>
        <div><button className="secondary-button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button>
          <span>Page {page} of {pageCount}</span>
          <button className="secondary-button" disabled={page >= pageCount} onClick={() => setPage(value => value + 1)}>Next</button></div>
      </footer>
    </section>}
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
