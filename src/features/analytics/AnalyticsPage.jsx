import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { BriefcaseBusiness, Download } from "lucide-react";
import EmptyState from "../../components/ui/EmptyState";
import Notice from "../../components/ui/Notice";
import PageHeader from "../../components/ui/PageHeader";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { getOverview, listAnalyticsJobs } from "./analyticsApi";

const SCORE_COLOR = "var(--lilac-ink)";
const STAGE_COLOR = "var(--lime-ink)";
const ASSESSMENT_COLORS = ["var(--lilac-ink)", "var(--amber-ink)", "var(--lime-ink)"];
const EMPTY_ROWS = [];

function sum(rows, column) {
  return rows.reduce((total, row) => total + (Number(row[column]) || 0), 0);
}

function formatPercent(value) {
  return value == null || !Number.isFinite(Number(value)) ? "—" : `${Number(value).toFixed(1)}%`;
}

function formatScore(value, n) {
  return n < 3 || value == null ? "Not enough data yet" : `${Number(value).toFixed(1)}%`;
}

function formatDays(value, n) {
  return n < 3 || value == null ? "Not enough data yet" : `${Number(value).toFixed(1)} days`;
}

function formatDuration(seconds, n) {
  if (n < 3 || seconds == null) return "Not enough data yet";
  const minutes = Number(seconds) / 60;
  return `${minutes < 60 ? `${minutes.toFixed(0)} min` : `${(minutes / 60).toFixed(1)} hr`}`;
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function downloadCsv(rows) {
  const columns = [
    ["job", "title"],
    ["status", "status"],
    ["applications", "applications"],
    ["evaluated", "evaluated"],
    ["ai_assisted_avg_score", "avg_score"],
    ["score_sample_size", "score_samples"],
    ["shortlisted", "shortlisted"],
    ["hired", "hired"],
  ];
  const lines = [
    columns.map(([label]) => label).join(","),
    ...rows.map(row => columns.map(([, key]) => {
      if (key === "avg_score" && row.score_samples < 3) return csvCell("Not enough data yet");
      if (key === "avg_score" && row.avg_score != null) return csvCell(`${Number(row.avg_score).toFixed(1)}%`);
      return csvCell(row[key]);
    }).join(",")),
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "skillproof-analytics.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function Metric({ label, value, detail, loading }) {
  return <article className={`analytics-metric d-card ${loading ? "is-loading" : ""}`}>
    <span>{label}</span>
    <strong>{loading ? " " : value}</strong>
    <small>{loading ? " " : detail}</small>
  </article>;
}

function ChartCard({ title, description, children, className = "" }) {
  return <section className={`analytics-card d-card ${className}`}>
    <header className="analytics-card-heading"><div><h2>{title}</h2><p>{description}</p></div></header>
    {children}
  </section>;
}

function ChartEmpty({ text }) {
  return <div className="analytics-chart-empty">{text}</div>;
}

export default function AnalyticsPage({ toast }) {
  const { org } = useAuth();
  const navigate = useNavigate();
  const [jobId, setJobId] = useState("");
  const [days, setDays] = useState(90);
  const [state, setState] = useState(null);
  const requestKey = `${org?.id ?? ""}:${jobId}:${days}`;

  useEffect(() => {
    if (!org?.id) return undefined;
    let active = true;
    Promise.all([
      getOverview(supabase, org.id, { jobId, days }),
      listAnalyticsJobs(supabase, org.id),
    ]).then(([data, jobs]) => {
      if (active) setState({ key: requestKey, data, jobs, error: "" });
    }).catch(error => {
      if (active) setState({ key: requestKey, data: null, jobs: [], error: error.message || "Could not load analytics." });
    });
    return () => { active = false; };
  }, [org?.id, jobId, days, requestKey]);

  const loading = state?.key !== requestKey;
  const error = !loading ? state?.error : "";
  const data = !loading ? state?.data : null;
  const jobs = !loading ? state?.jobs ?? EMPTY_ROWS : EMPTY_ROWS;
  const kpis = data?.kpis;
  const jobPerformance = data?.jobPerformance ?? EMPTY_ROWS;
  const assessmentFunnel = data?.assessmentFunnel ?? EMPTY_ROWS;
  const chartFunnel = useMemo(() => [
    ["Applications", "applications"],
    ["Invited", "invited"],
    ["Started", "started"],
    ["Submitted", "submitted"],
    ["Evaluated", "evaluated"],
    ["Shortlisted", "shortlisted"],
    ["Hired", "hired"],
  ].map(([label, key]) => ({ label, count: sum(jobPerformance, key) })), [jobPerformance]);
  const scoreDistribution = useMemo(() => {
    const counts = new Map((data?.scoreDistribution ?? [])
      .map(row => [Number(row.bucket_start), Number(row.candidates)]));
    return Array.from({ length: 10 }, (_, index) => {
      const start = index * 10;
      return { bucket: index === 9 ? "90–100%" : `${start}–${start + 9}%`, candidates: counts.get(start) ?? 0 };
    });
  }, [data?.scoreDistribution]);

  function exportRows() {
    downloadCsv(jobPerformance);
    toast(`Downloaded ${jobPerformance.length} job row${jobPerformance.length === 1 ? "" : "s"}`);
  }

  return <div className="analytics-page">
    <PageHeader
      eyebrow="INSIGHTS"
      title="Recruitment Analytics"
      description="Hiring funnel and assessment performance across your organization."
      actions={<button className="secondary-button" type="button" onClick={exportRows} disabled={!jobPerformance.length || loading}>
        <Download size={16}/>Export CSV
      </button>}
    />
    <div className="analytics-filters">
      <label>Job
        <select aria-label="Filter analytics by job" value={jobId} onChange={event => setJobId(event.target.value)}>
          <option value="">All jobs</option>
          {jobs.map(job => <option value={job.id} key={job.id}>{job.title}</option>)}
        </select>
      </label>
      <label>Time-to-evaluated range
        <select aria-label="Time-to-evaluated date range" value={days} onChange={event => setDays(Number(event.target.value))}>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
          <option value={365}>Last 365 days</option>
        </select>
      </label>
    </div>
    <p className="analytics-filter-note">
      The date range filters time-to-evaluated using application creation dates. Funnel totals, scores, and assessment completion are lifetime figures.
    </p>
    <Notice>AI-assisted scores are decision support only. A human makes every hiring decision.</Notice>
    {error && <div className="d-banner error" role="alert">{error}</div>}

    {!loading && !error && !jobs.length ? <EmptyState
      icon={BriefcaseBusiness}
      title="No jobs yet"
      description="Create a job to start collecting hiring and assessment performance data."
      action={{ label: "Create a job", onClick: () => navigate("/jobs/new") }}
    /> : <>
      <section className="analytics-metrics" aria-label="Hiring performance metrics">
        <Metric loading={loading} label="Completion rate" value={formatPercent(kpis?.completionRate)}
          detail={`${kpis?.completed ?? 0} completed / ${kpis?.invited ?? 0} invited · lifetime`}/>
        <Metric loading={loading} label="AI-assisted average score" value={formatScore(kpis?.avgScore, kpis?.scoreSamples ?? 0)}
          detail={`n = ${kpis?.scoreSamples ?? 0} current evaluations · lifetime`}/>
        <Metric loading={loading} label="Average days to evaluated" value={formatDays(kpis?.avgDaysToEvaluated, kpis?.timeSamples ?? 0)}
          detail={`n = ${kpis?.timeSamples ?? 0} applications · last ${days} days`}/>
        <Metric loading={loading} label="Shortlist rate" value={formatPercent(kpis?.shortlistRate)}
          detail={`${kpis?.shortlisted ?? 0} shortlisted / ${kpis?.evaluated ?? 0} evaluated · lifetime`}/>
      </section>

      <div className="analytics-chart-grid">
        <ChartCard title="Hiring funnel" description="Applications that have reached each stage">
          {loading ? <ChartEmpty text="Loading funnel…" /> : jobPerformance.length ? <div className="analytics-chart-scroll">
            <div className="analytics-funnel-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartFunnel} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
                  <CartesianGrid stroke="var(--line)" horizontal={false}/>
                  <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false}/>
                  <YAxis type="category" dataKey="label" width={95} axisLine={false} tickLine={false}/>
                  <Tooltip formatter={value => [value, "Applications"]}/>
                  <Bar dataKey="count" fill={STAGE_COLOR} radius={[0, 7, 7, 0]} barSize={20}/>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div> : <ChartEmpty text="No application data for this filter."/>}
        </ChartCard>

        <ChartCard title="AI-assisted score distribution" description="Current evaluation scores, grouped into ten-point bands">
          {loading ? <ChartEmpty text="Loading score distribution…" /> : scoreDistribution.some(row => row.candidates > 0)
            ? <div className="analytics-chart-scroll"><div className="analytics-score-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={scoreDistribution} margin={{ top: 8, right: 14, bottom: 4, left: 4 }}>
                  <CartesianGrid stroke="var(--line)" vertical={false}/>
                  <XAxis dataKey="bucket" axisLine={false} tickLine={false} fontSize={10}/>
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} fontSize={10}/>
                  <Tooltip formatter={value => [value, "Evaluations"]}/>
                  <Bar dataKey="candidates" fill={SCORE_COLOR} radius={[6, 6, 0, 0]} barSize={26}/>
                </BarChart>
              </ResponsiveContainer>
            </div></div> : <ChartEmpty text="No current evaluation scores for this filter."/>}
        </ChartCard>

        <ChartCard title="Assessment completion" description="Lifetime invitations, starts, and submissions by assessment" className="analytics-assessment-card">
          {loading ? <ChartEmpty text="Loading assessment performance…" /> : assessmentFunnel.length
            ? <div className="analytics-chart-scroll"><div className="analytics-assessment-chart" style={{ height: Math.max(260, assessmentFunnel.length * 44) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={assessmentFunnel} layout="vertical" margin={{ top: 5, right: 20, bottom: 5, left: 12 }}>
                  <CartesianGrid stroke="var(--line)" horizontal={false}/>
                  <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false}/>
                  <YAxis type="category" dataKey="title" width={150} axisLine={false} tickLine={false} fontSize={10}/>
                  <Tooltip/>
                  <Legend verticalAlign="bottom" height={28}/>
                  <Bar dataKey="invited" name="Invited" fill={ASSESSMENT_COLORS[0]} barSize={15} radius={[0, 4, 4, 0]}/>
                  <Bar dataKey="started" name="Started" fill={ASSESSMENT_COLORS[1]} barSize={15} radius={[0, 4, 4, 0]}/>
                  <Bar dataKey="completed" name="Completed" fill={ASSESSMENT_COLORS[2]} barSize={15} radius={[0, 4, 4, 0]}/>
                </BarChart>
              </ResponsiveContainer>
            </div></div> : <ChartEmpty text="No assessments for this filter."/>}
          {!loading && assessmentFunnel.length > 0 && <div className="analytics-time-list">
            {assessmentFunnel.map(assessment => <div key={assessment.assessment_id}>
              <span>{assessment.title}</span>
              <strong>{formatDuration(assessment.avg_time_spent_seconds, assessment.time_samples)}</strong>
              <small>avg completion time · n = {assessment.time_samples}</small>
            </div>)}
          </div>}
        </ChartCard>
      </div>

      <section className="analytics-card d-card">
        <header className="analytics-card-heading analytics-table-heading">
          <div><h2>Performance by job</h2><p>Sorted by applications · AI-assisted average scores include sample size</p></div>
        </header>
        {loading ? <div className="analytics-loading is-loading" role="status">Loading job performance…</div>
          : jobPerformance.length ? <div className="ui-table-wrap analytics-table-wrap">
            <table className="ui-table">
              <thead><tr><th>Job</th><th>Applications</th><th>Evaluated</th><th>AI-assisted average score</th><th>Shortlisted</th><th>Hired</th></tr></thead>
              <tbody>{jobPerformance.map(job => <tr key={job.job_id}>
                <td><strong>{job.title}</strong><small className="analytics-job-status">{job.status}</small></td>
                <td>{job.applications}</td>
                <td>{job.evaluated}</td>
                <td><strong>{formatScore(job.avg_score, job.score_samples)}</strong><small>n = {job.score_samples}</small></td>
                <td>{job.shortlisted}</td>
                <td>{job.hired}</td>
              </tr>)}</tbody>
            </table>
          </div> : <ChartEmpty text="No jobs match this filter."/>}
      </section>
    </>}
    {!loading && data?.assessmentFunnel?.length > 0 && <p className="analytics-average-footnote">
      Assessment average completion time is shown only when at least three submitted time records are available.
    </p>}
  </div>;
}
