import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Archive, Copy, Edit3, Plus, RotateCcw, Trash2 } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import {
  ASSESSMENT_PAGE_SIZE, duplicateAssessment, listAssessmentJobs, listAssessments,
  setAssessmentStatus, softDeleteAssessment,
} from "./assessmentsApi";

const WRITERS = ["owner", "admin", "recruiter"];
const STATUSES = ["draft", "published", "archived"];
const STATUS_CLASS = { draft: "draft", published: "active", archived: "rejected" };

function rowCount(rows) {
  return rows?.[0]?.count ?? 0;
}

function dateLabel(value) {
  return value ? new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—";
}

function getPendingRequest(cache, key, load) {
  const pending = cache.get(key);
  if (pending) return pending;
  const request = load();
  cache.set(key, request);
  const clear = () => {
    if (cache.get(key) === request) cache.delete(key);
  };
  request.then(clear, clear);
  return request;
}

export default function AssessmentsPage({ toast }) {
  const { org, role } = useAuth();
  const navigate = useNavigate();
  const canWrite = WRITERS.includes(role);
  const [jobs, setJobs] = useState([]);
  const [filters, setFilters] = useState({ jobId: "", status: "", search: "", page: 1 });
  const { jobId, status, search, page } = filters;
  const [result, setResult] = useState(null);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const pendingRequests = useRef(new Map());
  const orgId = org?.id ?? "";
  const requestKey = `${orgId}:${jobId}:${status}:${debouncedSearch}:${page}:${refresh}`;
  const current = result?.key === requestKey ? result : null;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!orgId) return;
    let active = true;
    getPendingRequest(pendingRequests.current, `jobs:${orgId}`, () => listAssessmentJobs(supabase, orgId))
      .then(data => { if (active) setJobs(data); })
      .catch(reason => { if (active) setError(reason.message || "Could not load jobs."); });
    return () => { active = false; };
  }, [orgId]);

  useEffect(() => {
    if (!orgId) return;
    let active = true;
    const key = `${orgId}:${jobId}:${status}:${debouncedSearch}:${page}:${refresh}`;
    getPendingRequest(pendingRequests.current, `assessments:${key}`, () =>
      listAssessments(supabase, orgId, { jobId, status, search: debouncedSearch, page }))
      .then(data => { if (active) setResult({ key, ...data }); })
      .catch(reason => { if (active) setResult({ key, error: reason.message || "Could not load assessments." }); });
    return () => { active = false; };
  }, [orgId, jobId, status, debouncedSearch, page, refresh]);

  async function doAction(id, action) {
    setBusyId(id);
    setError("");
    try {
      if (action === "duplicate") {
        const copy = await duplicateAssessment(supabase, orgId, id);
        toast("Assessment duplicated");
        navigate(`/assessments/${copy.id}`);
      } else if (action === "delete") {
        const item = current.assessments.find(assessment => assessment.id === id);
        if (!window.confirm(`Delete "${item.title}"? This draft has no invitations.`)) return;
        await softDeleteAssessment(supabase, orgId, id);
        toast("Assessment deleted");
        setFilters(value => ({ ...value, page: 1 }));
        setRefresh(value => value + 1);
      } else {
        const status = action === "archive" ? "archived" : "draft";
        await setAssessmentStatus(supabase, orgId, id, status);
        toast(status === "archived" ? "Assessment archived" : "Assessment restored as a draft");
        setFilters(value => ({ ...value, page: 1 }));
        setRefresh(value => value + 1);
      }
    } catch (reason) {
      setError(reason.message || "Could not update this assessment.");
    } finally {
      setBusyId("");
    }
  }

  function updateFilter(key, value) {
    setFilters(currentFilters => ({ ...currentFilters, [key]: value, page: 1 }));
  }

  const pages = Math.max(1, Math.ceil((current?.count ?? 0) / ASSESSMENT_PAGE_SIZE));

  return <div className="assessments-page">
    <header className="d-head">
      <div><small>RECRUITMENT / ASSESSMENTS</small><h1>Assessments</h1>
        <p>Review practical assessments and prepare them for candidates.</p></div>
      {canWrite && <button className="primary-button" onClick={() => navigate("/assessments/new")}><Plus size={17}/>New assessment</button>}
    </header>
    <div className="assessment-list-filters">
      <label>Search assessments<input value={filters.search} onChange={event => updateFilter("search", event.target.value)} placeholder="Search by title…"/></label>
      <label>Job<select value={filters.jobId} onChange={event => updateFilter("jobId", event.target.value)}>
        <option value="">All jobs</option>{jobs.map(job => <option value={job.id} key={job.id}>{job.title}</option>)}
      </select></label>
      <label>Status<select value={filters.status} onChange={event => updateFilter("status", event.target.value)}>
        <option value="">All statuses</option>{STATUSES.map(status => <option value={status} key={status}>{status}</option>)}
      </select></label>
    </div>
    {error && <div className="d-banner error" role="alert">{error}</div>}
    {!current ? <div className="d-card is-loading jobs-form-loading" role="status">Loading assessments…</div>
      : current.error ? <div className="d-banner error" role="alert">{current.error}</div>
        : current.assessments.length === 0 ? <div className="d-card d-empty">
          <strong>{filters.search || filters.jobId || filters.status ? "No assessments match these filters." : "No assessments yet."}</strong>
          <p>{canWrite ? "Create an assessment for one of your jobs to get started." : "Assessments for your organization will appear here."}</p>
          {canWrite && <button className="primary-button" onClick={() => navigate("/assessments/new")}><Plus size={16}/>Create your first assessment</button>}
        </div> : <section className="d-card assessment-list-card">
          <div className="table-wrap"><table>
            <thead><tr><th>Assessment</th><th>Job</th><th>Status</th><th>Tasks</th><th>Duration</th><th>Invitations</th><th>Updated</th><th>Actions</th></tr></thead>
            <tbody>{current.assessments.map(assessment => {
              const invitations = rowCount(assessment.invitations);
              return <tr key={assessment.id}>
                <td><Link className="assessment-table-title" to={`/assessments/${assessment.id}`}>{assessment.title}</Link>
                  {assessment.generated_by_ai && <small className="assessment-ai-tag">AI-generated</small>}</td>
                <td>{assessment.job?.title ?? "—"}</td>
                <td><span className={`status status-${STATUS_CLASS[assessment.status]}`}>{assessment.status}</span></td>
                <td>{rowCount(assessment.assessment_tasks)}</td>
                <td>{assessment.duration_minutes} min</td>
                <td>{invitations}</td>
                <td>{dateLabel(assessment.updated_at)}</td>
                <td><details className="assessment-row-actions"><summary aria-label={`Actions for ${assessment.title}`}>Actions</summary>
                  <div>
                    <Link to={`/assessments/${assessment.id}`}><Edit3 size={14}/>{canWrite ? "Edit" : "View"}</Link>
                    {canWrite && <button disabled={busyId === assessment.id} onClick={() => doAction(assessment.id, "duplicate")}><Copy size={14}/>Duplicate</button>}
                    {canWrite && (assessment.status === "archived"
                      ? <button disabled={busyId === assessment.id} onClick={() => doAction(assessment.id, "restore")}><RotateCcw size={14}/>Restore</button>
                      : <button disabled={busyId === assessment.id} onClick={() => doAction(assessment.id, "archive")}><Archive size={14}/>Archive</button>)}
                    {canWrite && assessment.status === "draft" && invitations === 0 &&
                      <button className="assessment-danger-action" disabled={busyId === assessment.id} onClick={() => doAction(assessment.id, "delete")}><Trash2 size={14}/>Delete</button>}
                  </div>
                </details></td>
              </tr>;
            })}</tbody>
          </table></div>
          <div className="assessment-pagination"><span>{current.count} assessment{current.count === 1 ? "" : "s"}</span>
            <div><button disabled={filters.page <= 1} onClick={() => setFilters(value => ({ ...value, page: value.page - 1 }))}>Previous</button>
              <span>Page {filters.page} of {pages}</span>
              <button disabled={filters.page >= pages} onClick={() => setFilters(value => ({ ...value, page: value.page + 1 }))}>Next</button></div>
          </div>
        </section>}
  </div>;
}
