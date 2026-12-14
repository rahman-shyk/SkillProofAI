import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lightbulb } from "lucide-react";
import EmptyState from "../../components/ui/EmptyState";
import Notice from "../../components/ui/Notice";
import PageHeader from "../../components/ui/PageHeader";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { getSkillInsights, listAnalyticsJobs } from "./analyticsApi";

const SKILL_CATEGORIES = [
  ["language", "Languages"],
  ["frontend", "Frontend"],
  ["backend", "Backend"],
  ["database", "Databases"],
  ["tooling", "Tooling"],
  ["testing", "Testing"],
  ["practice", "Practices"],
  ["other", "Other"],
];
const EMPTY_ROWS = [];

function formatScore(value, n) {
  return n < 3 || value == null ? "Not enough data yet" : `${Number(value).toFixed(1)}%`;
}

function formatGap(value) {
  if (value == null) return "No benchmark";
  const amount = Math.abs(Number(value)).toFixed(1);
  return value >= 0 ? `+${amount} vs target` : `−${amount} vs target`;
}

export default function SkillInsightsPage() {
  const { org } = useAuth();
  const navigate = useNavigate();
  const [jobId, setJobId] = useState("");
  const [category, setCategory] = useState("");
  const [state, setState] = useState(null);
  const requestKey = `${org?.id ?? ""}:${jobId}:${category}`;

  useEffect(() => {
    if (!org?.id) return undefined;
    let active = true;
    Promise.all([
      getSkillInsights(supabase, org.id, { category, jobId }),
      listAnalyticsJobs(supabase, org.id),
    ]).then(([skills, jobs]) => {
      if (active) setState({ key: requestKey, skills, jobs, error: "" });
    }).catch(error => {
      if (active) setState({
        key: requestKey,
        skills: [],
        jobs: [],
        error: error.message || "Could not load skill insights.",
      });
    });
    return () => { active = false; };
  }, [org?.id, jobId, category, requestKey]);

  const loading = state?.key !== requestKey;
  const error = !loading ? state?.error : "";
  const skills = !loading ? state?.skills ?? EMPTY_ROWS : EMPTY_ROWS;
  const jobs = !loading ? state?.jobs ?? EMPTY_ROWS : EMPTY_ROWS;
  const hasBenchmarkData = skills.some(skill => skill.target_n > 0);

  return <div className="analytics-page skill-insights-page">
    <PageHeader
      eyebrow="INSIGHTS"
      title="Skill Insights"
      description="Compare candidate skill performance with job benchmarks."
    />
    <div className="analytics-filters">
      <label>Job benchmark
        <select aria-label="Filter skill insights by job" value={jobId} onChange={event => setJobId(event.target.value)}>
          <option value="">All organization jobs</option>
          {jobs.map(job => <option value={job.id} key={job.id}>{job.title}</option>)}
        </select>
      </label>
      <label>Skill category
        <select aria-label="Filter skills by category" value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">All categories</option>
          {SKILL_CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
    <Notice>Skill scores are AI-assisted decision support only. People make every hiring decision.</Notice>
    {error && <div className="d-banner error" role="alert">{error}</div>}
    {!loading && !error && !jobs.length ? <EmptyState
      icon={Lightbulb}
      title="No jobs yet"
      description="Create a job and define its skill benchmarks to start seeing skill insights."
      action={{ label: "Create a job", onClick: () => navigate("/jobs/new") }}
    /> : <section className="analytics-card d-card skill-insights-list">
      <header className="analytics-card-heading">
        <div><h2>Skills ranked by AI-assisted average</h2>
          <p>{hasBenchmarkData
            ? jobId ? "The marker shows this job's target for each skill." : "Average targets show when at least three jobs contribute a target."
            : "No job skill benchmarks have been set yet."}</p>
        </div>
        {jobId && jobs.find(job => job.id === jobId) && <span className="chip">{jobs.find(job => job.id === jobId).title}</span>}
      </header>
      {loading ? <div className="analytics-loading is-loading" role="status">Loading skill data…</div>
        : skills.length ? <ol className="skill-insights-rows">
          {skills.map((skill, index) => {
            const scoreAvailable = skill.n >= 3 && skill.avg_score != null;
            const gapClass = skill.gap == null ? "is-neutral" : skill.gap < 0 ? "is-below" : "is-above";
            return <li className="skill-insight-row" key={skill.skill_id}>
              <span className="skill-insight-rank">{index + 1}</span>
              <div className="skill-insight-main">
                <div className="skill-insight-heading">
                  <div><h3>{skill.skill}</h3><span className="chip">{skill.category}</span></div>
                  <div className="skill-insight-stats">
                    <strong>{formatScore(skill.avg_score, skill.n)}</strong>
                    <small>n = {skill.n}</small>
                  </div>
                </div>
                <div
                  className={`skill-insight-track ${scoreAvailable ? "" : "is-unavailable"}`}
                  role="img"
                  aria-label={scoreAvailable
                    ? `${skill.skill}: ${Number(skill.avg_score).toFixed(1)} percent average, target ${skill.avg_target == null ? "not set" : `${Number(skill.avg_target).toFixed(1)} percent`}`
                    : `${skill.skill}: not enough data yet, sample size ${skill.n}`}
                >
                  {scoreAvailable && <span className="skill-insight-fill" style={{ width: `${Math.min(100, Math.max(0, Number(skill.avg_score)))}%` }}/>}
                  {skill.avg_target != null && <i className="skill-insight-target" style={{ left: `${Math.min(100, Math.max(0, Number(skill.avg_target)))}%` }}/>}
                </div>
                <div className="skill-insight-footer">
                  <small>{skill.avg_target != null
                    ? `${jobId ? "Job target" : "Average target"} ${Number(skill.avg_target).toFixed(1)}% · n = ${skill.target_n} job${skill.target_n === 1 ? "" : "s"}`
                    : skill.target_n ? `Not enough benchmark data yet · n = ${skill.target_n} jobs` : "No job benchmark"}</small>
                  <span className={`skill-insight-gap ${gapClass}`}>{scoreAvailable ? formatGap(skill.gap) : "Gap unavailable"}</span>
                </div>
              </div>
            </li>;
          })}
        </ol> : <div className="analytics-chart-empty">No skill evaluations match these filters yet.</div>}
    </section>}
  </div>;
}
