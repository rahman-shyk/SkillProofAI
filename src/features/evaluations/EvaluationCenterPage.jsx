import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ClipboardCheck, Download, GitCompareArrows, Search } from "lucide-react";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import SearchInput from "../../components/ui/SearchInput";
import StatusTabs from "../../components/ui/StatusTabs";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import EvaluationQueueTable from "./EvaluationQueueTable";
import {
  EVALUATION_PAGE_SIZE,
  listEvaluationCounts,
  listEvaluationJobs,
  listEvaluationQueue,
  listFailedEvaluations,
  listPerformanceReports,
  listReportsForExport,
  rerunEvaluation,
} from "./evaluationsApi";

const REVIEW_TABS = [
  { key: "pending_review", label: "Needs review" },
  { key: "approved", label: "Approved" },
  { key: "overridden", label: "Overridden" },
  { key: "failed", label: "Failed" },
];
const REPORT_TABS = [
  { key: "all", label: "All reports" },
  { key: "pending_review", label: "Needs review" },
  { key: "approved", label: "Approved" },
  { key: "overridden", label: "Overridden" },
];

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function downloadCsv(rows) {
  const header = ["name", "job", "score", "band", "stage", "date"];
  const lines = [
    header.join(","),
    ...rows.map(row => [
      row.full_name,
      row.job_title,
      row.score == null ? "" : `${Number(row.score).toFixed(2)}%`,
      row.advisory_band,
      row.stage,
      row.evaluated_at ? new Date(row.evaluated_at).toISOString() : "",
    ].map(csvCell).join(",")),
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "skillproof-performance-reports.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export default function EvaluationCenterPage({ toast, reports = false }) {
  const { org } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState(reports ? "all" : "pending_review");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [jobId, setJobId] = useState("");
  const [band, setBand] = useState("");
  const [sort, setSort] = useState(reports ? "date_desc" : "score_desc");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [counts, setCounts] = useState({ pending_review: 0, approved: 0, overridden: 0, failed: 0 });
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [reload, setReload] = useState(0);
  const [comparisonSelection, setComparisonSelection] = useState([]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!org?.id || !supabase) return undefined;
    let stale = false;
    const filters = { jobId, band, search: debouncedSearch, sort, page };
    Promise.all([
      listEvaluationCounts(supabase, org.id),
      listEvaluationJobs(supabase, org.id),
      reports
        ? listPerformanceReports(supabase, org.id, { ...filters, reviewStatus: tab === "all" ? "" : tab })
        : tab === "failed"
          ? listFailedEvaluations(supabase, org.id, filters)
          : listEvaluationQueue(supabase, org.id, { ...filters, reviewStatus: tab }),
    ]).then(([nextCounts, nextJobs, result]) => {
      if (stale) return;
      setCounts(nextCounts);
      setJobs(nextJobs);
      setRows(result.rows);
      setCount(result.count);
      setError("");
    }).catch(reason => {
      if (!stale) setError(reason.message || "Could not load evaluations.");
    }).finally(() => {
      if (!stale) setLoading(false);
    });
    return () => { stale = true; };
  }, [org?.id, reports, tab, jobId, band, debouncedSearch, sort, page, reload]);

  const tabs = useMemo(() => (reports ? REPORT_TABS : REVIEW_TABS).map(item => ({
    ...item,
    count: item.key === "all" ? counts.pending_review + counts.approved + counts.overridden
      : counts[item.key] ?? 0,
  })), [reports, counts]);

  async function retry(row) {
    setBusyId(row.submission_id);
    setActionError("");
    try {
      const result = await rerunEvaluation(supabase, row.submission_id);
      toast(result?.status === "evaluating" ? "Evaluation is already in progress" : "Evaluation retry started");
      setLoading(true);
      setReload(value => value + 1);
    } catch (reason) {
      setActionError(reason.message || "The evaluation could not be retried.");
    } finally {
      setBusyId(null);
    }
  }

  async function exportReports() {
    if (!org?.id) return;
    setExporting(true);
    setActionError("");
    try {
      const exportRows = await listReportsForExport(supabase, org.id, {
        jobId, band, search: debouncedSearch, sort, reviewStatus: tab === "all" ? "" : tab,
      });
      downloadCsv(exportRows);
      toast(`Downloaded ${exportRows.length} report${exportRows.length === 1 ? "" : "s"}`);
    } catch (reason) {
      setActionError(reason.message || "The reports could not be exported.");
    } finally {
      setExporting(false);
    }
  }

  function toggleComparisonSelection(row) {
    setComparisonSelection(current => current.some(item => item.application_id === row.application_id)
      ? current.filter(item => item.application_id !== row.application_id)
      : current.length < 4
        && (!current.length || current[0].job_id === row.job_id)
        ? [...current, row]
        : current);
  }

  function openComparison() {
    if (comparisonSelection.length < 2) return;
    const params = new URLSearchParams({
      job: comparisonSelection[0].job_id,
      apps: comparisonSelection.map(row => row.application_id).join(","),
    });
    navigate(`/comparison?${params.toString()}`);
  }

  const totalPages = Math.max(1, Math.ceil(count / EVALUATION_PAGE_SIZE));
  const title = reports ? "Performance Reports" : "Evaluation Center";
  const selectedJobId = comparisonSelection[0]?.job_id ?? "";

  if (!org?.id || !supabase) return <main className="ui-page eval-page">
    <div className="d-banner error" role="alert">An organization workspace is required to view evaluations.</div>
  </main>;

  return <main className={`ui-page eval-page ${loading ? "is-loading" : ""}`}>
    <PageHeader
      eyebrow="Evaluation"
      title={title}
      description={reports
        ? "Review and export evaluated candidate performance."
        : "Review AI-assisted results before making a hiring decision."}
      actions={<>
        {reports && <button className="secondary-button" type="button" onClick={exportReports} disabled={exporting || loading}>
          <Download size={16} aria-hidden="true"/>{exporting ? "Preparing…" : "Download CSV"}
        </button>}
        {!reports && tab !== "failed" && <>
          <span className="ui-count">{comparisonSelection.length} / 4 selected</span>
          <button className="secondary-button" type="button" onClick={openComparison} disabled={comparisonSelection.length < 2}>
            <GitCompareArrows size={16} aria-hidden="true"/>Compare
          </button>
        </>}
      </>}
    />
    <p className="eval-decision-note">AI-assisted evaluation. Decision support only; the hiring decision is yours.</p>
    {error && <div className="d-banner error" role="alert">{error}</div>}
    {actionError && <div className="d-banner error" role="alert">{actionError}</div>}
    <StatusTabs tabs={tabs} value={tab} onChange={value => { setTab(value); setPage(1); setLoading(true); setError(""); }}/>
    <div className="ui-toolbar eval-toolbar">
      <SearchInput value={search} onChange={value => { setSearch(value); setPage(1); setLoading(true); setError(""); }} placeholder="Search candidates"/>
      <span className="ui-count">{count} {reports ? "reports" : tab === "failed" ? "failed evaluations" : "evaluations"}</span>
      <label className="ui-filter-select">Job
        <select value={jobId} onChange={event => { setJobId(event.target.value); setPage(1); setLoading(true); setError(""); }}>
          <option value="">All jobs</option>
          {jobs.map(job => <option key={job.id} value={job.id}>{job.title}</option>)}
        </select>
      </label>
      {tab !== "failed" && <label className="ui-filter-select">Advisory band
        <select value={band} onChange={event => { setBand(event.target.value); setPage(1); setLoading(true); setError(""); }}>
          <option value="">All bands</option>
          <option value="strong">Strong</option>
          <option value="good">Good</option>
          <option value="mixed">Mixed</option>
          <option value="weak">Weak</option>
        </select>
      </label>}
      <label className="ui-filter-select">Sort by
        <select value={sort} onChange={event => { setSort(event.target.value); setPage(1); setLoading(true); setError(""); }}>
          <option value="score_desc">Highest score</option>
          <option value="score_asc">Lowest score</option>
          <option value="date_desc">Newest</option>
          <option value="date_asc">Oldest</option>
        </select>
      </label>
    </div>
    {loading ? <div className="d-card eval-loading" role="status">Loading {reports ? "reports" : "evaluations"}…</div>
      : rows.length ? <>
        <EvaluationQueueTable
          rows={rows}
          failed={!reports && tab === "failed"}
          busyId={busyId}
          onRetry={retry}
          onOpenReport={applicationId => navigate(`/reports/${applicationId}`)}
          selectable={!reports && tab !== "failed"}
          selectedIds={comparisonSelection.map(row => row.application_id)}
          selectionJobId={selectedJobId}
          onToggleSelection={toggleComparisonSelection}
        />
        <div className="ui-pager">
          <span>{count} {reports ? "reports" : "evaluations"}</span>
          <div>
            <button type="button" className="secondary-button" disabled={page <= 1} onClick={() => { setPage(value => value - 1); setLoading(true); }}>Previous</button>
            <span>Page {page} of {totalPages}</span>
            <button type="button" className="secondary-button" disabled={page >= totalPages} onClick={() => { setPage(value => value + 1); setLoading(true); }}>Next</button>
          </div>
        </div>
      </> : <div className="ui-card"><EmptyState
        icon={debouncedSearch ? Search : ClipboardCheck}
        title={debouncedSearch ? "No matching reports" : reports ? "No reports yet" : tab === "failed" ? "No failed evaluations" : "No evaluations to review"}
        description={debouncedSearch
          ? "Try a different candidate name or adjust the filters."
          : reports ? "Evaluated candidate reports will appear here."
            : tab === "failed" ? "Evaluation retries that need attention will appear here."
              : "Completed assessments will appear here after evaluation."}
      /></div>}
  </main>;
}
