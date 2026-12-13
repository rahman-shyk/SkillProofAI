import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Archive, ClipboardCheck, Copy, Edit3, Plus, RotateCcw, Trash2 } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { EmptyState, PageHeader, RowMenu, SearchInput, StatusTabs } from "../../components/ui";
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
  const statusTabs = [
    { key: "", label: "All" },
    ...STATUSES.map(value => ({ key: value, label: value[0].toUpperCase() + value.slice(1) })),
  ].map(tab => ({
    ...tab,
    count: current?.counts?.[tab.key || "all"]
      ?? (filters.status === tab.key && current ? current.count : "—"),
  }));

  return <div className="ui-page">
    <PageHeader eyebrow="Recruitment" title="Assessments"
      description="Review practical assessments and prepare them for candidates."
      actions={canWrite && <button className="primary-button" onClick={() => navigate("/assessments/new")}><Plus size={17}/>New assessment</button>}/>
    <StatusTabs tabs={statusTabs} value={filters.status} onChange={value => updateFilter("status", value)}/>
    <div className="ui-toolbar">
      <SearchInput value={filters.search} onChange={value => updateFilter("search", value)} placeholder="Search assessments…"/>
      <label className="ui-filter-select">Job<select value={filters.jobId} onChange={event => updateFilter("jobId", event.target.value)}>
        <option value="">All jobs</option>{jobs.map(job => <option value={job.id} key={job.id}>{job.title}</option>)}
      </select></label>
      <span className="ui-count">{current?.count ?? "—"} assessment{current?.count === 1 ? "" : "s"}</span>
    </div>
    {error && <div className="d-banner error" role="alert">{error}</div>}
    {!current ? <div className="ui-card is-loading" role="status">Loading assessments…</div>
      : current.error ? <div className="d-banner error" role="alert">{current.error}</div>
        : current.assessments.length === 0 ? <section className="ui-card">
          <EmptyState
            icon={ClipboardCheck}
            title={filters.search || filters.jobId || filters.status ? "No assessments match these filters" : "No assessments yet"}
            description={canWrite ? "Create an assessment for one of your jobs to get started." : "Assessments for your organization will appear here."}
            action={canWrite ? { label: "Create assessment", icon: Plus, onClick: () => navigate("/assessments/new") } : undefined}
          />
        </section> : <section className="ui-card">
          <div className="ui-table-wrap"><table className="ui-table">
            <thead><tr><th>Assessment &amp; job</th><th>Status</th><th>Tasks &amp; duration</th><th>Invitations</th><th>Updated</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{current.assessments.map(assessment => {
              const invitations = rowCount(assessment.invitations);
              return <tr key={assessment.id}>
                <td><div className="ui-cell"><Link className="ui-cell-title" to={`/assessments/${assessment.id}`}>{assessment.title}</Link>
                  <small>{assessment.job?.title ?? "—"}</small>
                  {assessment.generated_by_ai && <small className="ui-muted">AI-generated</small>}</div></td>
                <td><span className={`status status-${STATUS_CLASS[assessment.status]}`}>{assessment.status}</span></td>
                <td><div className="ui-cell"><strong>{rowCount(assessment.assessment_tasks)} tasks</strong><small>{assessment.duration_minutes} min</small></div></td>
                <td>{invitations}</td>
                <td>{dateLabel(assessment.updated_at)}</td>
                <td className="ui-end"><RowMenu label={`Actions for ${assessment.title}`} items={[
                  { label: canWrite ? "Edit" : "View", icon: Edit3, onClick: () => navigate(`/assessments/${assessment.id}`) },
                  ...(canWrite ? [
                    { label: "Duplicate", icon: Copy, disabled: busyId === assessment.id, onClick: () => doAction(assessment.id, "duplicate") },
                    assessment.status === "archived"
                      ? { label: "Restore", icon: RotateCcw, disabled: busyId === assessment.id, onClick: () => doAction(assessment.id, "restore") }
                      : { label: "Archive", icon: Archive, disabled: busyId === assessment.id, onClick: () => doAction(assessment.id, "archive") },
                    ...(assessment.status === "draft" && invitations === 0
                      ? [{ label: "Delete", icon: Trash2, danger: true, disabled: busyId === assessment.id, onClick: () => doAction(assessment.id, "delete") }]
                      : []),
                  ] : []),
                ]}/></td>
              </tr>;
            })}</tbody>
          </table></div>
          <div className="ui-pager"><span>{current.count} assessment{current.count === 1 ? "" : "s"}</span>
            <div><button className="secondary-button" disabled={filters.page <= 1} onClick={() => setFilters(value => ({ ...value, page: value.page - 1 }))}>Previous</button>
              <span>Page {filters.page} of {pages}</span>
              <button className="secondary-button" disabled={filters.page >= pages} onClick={() => setFilters(value => ({ ...value, page: value.page + 1 }))}>Next</button></div>
          </div>
        </section>}
  </div>;
}
