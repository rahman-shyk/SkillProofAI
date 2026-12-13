import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowUpRight, Check, CalendarClock, ClipboardCheck, Download, Eye, FileText, Mail,
  MessageCircle, Plus, Sparkles, MoreHorizontal, Activity
} from "lucide-react";
import { useAuth } from "../auth/authContext";
import { useDashboard } from "./dashboardContext";
import { EVALUATED_INDEX } from "./dashboardApi";

const EMPTY = {
  kpis: { awaiting: 0, avg: null, openJobs: 0, pending: 0, nextDeadline: null },
  stages: ["Applied", "Invited", "Started", "Completed", "Evaluated", "Shortlisted", "Hired"].map(s => [s, 0]),
  hero: null, skills: [], summary: null, candidates: [], jobs: [],
};

function Onboarding() {
  const { createOrganization } = useAuth();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError("");
    try { await createOrganization(name); } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <form className="d-card d-onboard" onSubmit={submit}>
      <h2>Set up your company</h2>
      <p>Create your workspace to start posting jobs and assessing candidates.</p>
      <input required minLength={2} placeholder="Company name" value={name} onChange={e => setName(e.target.value)} />
      {error && <div className="auth-note">{error}</div>}
      <button className="primary-button" disabled={busy}>{busy ? "Creating…" : "Create workspace"}</button>
    </form>
  );
}

export default function Dashboard({ toast }) {
  const { mode, loading, error, data } = useDashboard();
  const { org, role } = useAuth();
  const navigate = useNavigate();
  const canCreateJob = ["owner", "admin", "recruiter"].includes(role);
  const [tab, setTab] = useState("candidates");

  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const head = (
    <header className="d-head">
      <div><small>{org ? `${org.name} · ${today}` : today}</small><h1>Hiring overview</h1></div>
      <div className="header-actions">
        <button className="secondary-button" onClick={() => toast("Report export prepared")}><Download size={16} />Export</button>
        {canCreateJob && <button className="primary-button" onClick={() => navigate("/jobs/new")}><Plus size={17} />Create job</button>}
      </div>
    </header>
  );

  if (mode === "candidate") return <>{head}<div className="d-card d-onboard"><h2>This workspace is for companies</h2><p>You’re signed in with a candidate account. Open your assessment invitation link to take an assessment.</p></div></>;
  if (mode === "no-org") return <>{head}<Onboarding /></>;

  const view = data ?? EMPTY;
  const { kpis, stages, hero, skills, summary, candidates, jobs } = view;
  const [first, ...rest] = (hero?.name ?? "").split(" ");

  return (
    <div className={loading ? "is-loading" : ""}>
      {mode === "demo" && <div className="d-banner"><Sparkles size={15} />Demo data. <Link to="/login">Sign in</Link> to see your live numbers.</div>}
      {error && <div className="d-banner error">Couldn’t load your data: {error}</div>}
      {head}
      <p className="ai-decision-note">AI scores and summaries are decision support only. A human makes every hiring decision.</p>

      <section className="d-grid">
        {hero ? (
          <article className="d-card d-hero">
            <div className="d-photo">{hero.initials}</div>
            <div className="d-hero-body">
              <div className="d-chips"><span className="chip dark"><Sparkles size={12} />Needs your decision</span></div>
              <h2 className="d-name">{first}<br /><em>{rest.join(" ")}</em></h2>
              <p className="d-meta">{hero.role} · {hero.experience} · Assessed {hero.date}</p>
              <span className="d-sticker">{hero.score}% match</span>
              <div className="d-chips">{hero.skills.map(s => <span className="chip ghost" key={s}>{s}</span>)}</div>
              <div className="d-actions">
                <a className="round" aria-label="Email candidate" href={`mailto:${hero.email}`}><Mail size={18} /></a>
                <button className="round" aria-label="Message candidate" onClick={() => toast("Messaging is coming soon")}><MessageCircle size={18} /></button>
                <button className="primary-button" onClick={() => hero.applicationId
                  ? navigate(`/reports/${hero.applicationId}`)
                  : toast("Sign in to open a live candidate report")}><FileText size={16} />Open report</button>
              </div>
            </div>
          </article>
        ) : (
          <article className="d-card d-hero d-hero-empty">
            <div><span className="chip dark"><Check size={12} />All caught up</span>
              <h2 className="d-name">Nothing needs<br /><em>a decision</em></h2>
              <p className="d-meta">Completed assessments waiting for your review will show up here, best score first.</p></div>
          </article>
        )}

        <article className="d-card">
          <div className="d-label">Awaiting review<span className="d-round"><ClipboardCheck size={16} /></span></div>
          <div className="d-big">{kpis.awaiting}</div><div className="d-sub">{kpis.awaiting === 1 ? "report needs" : "reports need"} your decision</div>
        </article>
        <article className="d-card">
          <div className="d-label">Avg. score<span className="d-bars">{[40, 52, 48, 70, 76, 100].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</span></div>
          <div className="d-big">{kpis.avg == null ? "—" : `${kpis.avg}%`}</div><div className="d-sub">across evaluated candidates</div>
        </article>
        <article className="d-card d-lime">
          <div className="d-label">Open roles<span className="d-round"><Activity size={16} /></span></div>
          <div className="d-big">{kpis.openJobs}</div><div className="d-sub">accepting applications</div>
        </article>
        <article className="d-card d-black">
          <div className="d-label">Next deadline<span className="d-round"><CalendarClock size={16} /></span></div>
          <div className="d-big">{kpis.nextDeadline ?? "—"}</div><div className="d-sub"><b>{kpis.pending}</b> invitations awaiting a response</div>
        </article>
      </section>

      <section className="d-card d-journey">
        <div className="d-jhead"><h2>Hiring journey</h2><span className="chip">All open roles</span><small>Stage {EVALUATED_INDEX + 1} needs attention</small></div>
        <div className="d-steps">
          {stages.map(([name, count], i) => (
            <div key={name} className={`d-step ${i < EVALUATED_INDEX ? "done" : i === EVALUATED_INDEX ? "now" : ""}`}>
              <span className="d-dot">{i < EVALUATED_INDEX ? <Check size={16} /> : i === EVALUATED_INDEX ? <Eye size={16} /> : null}</span>
              <strong>{name}</strong><small>{i === EVALUATED_INDEX ? `${count} · ${kpis.awaiting} to review` : count}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="d-lower">
        <article className="d-card">
          <div className="d-tabrow">
            <div className="d-tabs">
              <button className={tab === "candidates" ? "on" : ""} onClick={() => setTab("candidates")}>Candidates<sup>{candidates.length}</sup></button>
              <button className={tab === "jobs" ? "on" : ""} onClick={() => setTab("jobs")}>Jobs<sup>{jobs.length}</sup></button>
            </div>
            {tab === "jobs" ? <Link className="text-button" to="/jobs">View all <ArrowUpRight size={15} /></Link>
              : <button className="text-button" onClick={() => toast("Showing everything")}>View all <ArrowUpRight size={15} /></button>}
          </div>
          <div className="table-wrap">
            {tab === "candidates" ? (
              <table><thead><tr><th>Candidate</th><th>Role</th><th>Score</th><th>Status</th><th></th></tr></thead><tbody>
                {candidates.map(c => <tr key={c.id}
                  className={c.applicationId ? "dashboard-report-row" : ""}
                  role={c.applicationId ? "link" : undefined}
                  tabIndex={c.applicationId ? 0 : undefined}
                  aria-label={c.applicationId ? `Open report for ${c.name}` : undefined}
                  onClick={event => {
                    if (c.applicationId && !event.target.closest("a,button")) navigate(`/reports/${c.applicationId}`);
                  }}
                  onKeyDown={event => {
                    if (c.applicationId && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      navigate(`/reports/${c.applicationId}`);
                    }
                  }}>
                  <td><div className="candidate-cell"><span className="avatar">{c.initials}</span><div><strong>{c.name}</strong><small>{c.date}</small></div></div></td>
                  <td>{c.role}</td>
                  <td>{c.score == null ? <span className="d-sub">Not scored</span> : <div className="d-score"><span><i style={{ width: `${c.score}%` }} /></span>{c.score}</div>}</td>
                  <td><span className={`status status-${c.pill}`}>{c.status}</span></td>
                  <td><button className="table-menu" onClick={() => toast(`Actions for ${c.name}`)}><MoreHorizontal size={16} /></button></td>
                </tr>)}
                {!candidates.length && <tr><td colSpan={5} className="d-empty">No candidates yet. Invite someone to an assessment to get started.</td></tr>}
              </tbody></table>
            ) : (
              <table><thead><tr><th>Role</th><th>Department</th><th>Applicants</th><th>Assessment</th><th>Status</th></tr></thead><tbody>
                {jobs.map(j => <tr key={j.id}>
                  <td><Link className="table-title" to={`/jobs/${j.id}`}>{j.title}</Link></td><td>{j.department}</td><td>{j.applicants}</td><td>{j.assessment}</td>
                  <td><span className={`status status-${j.pill}`}>{j.status}</span></td>
                </tr>)}
                {!jobs.length && <tr><td colSpan={5} className="d-empty">No jobs yet. Create your first job to begin.</td></tr>}
              </tbody></table>
            )}
          </div>
        </article>

        <article className="d-card">
          <div className="panel-heading"><div><h2>Skill breakdown</h2><p>{hero ? `${hero.name} vs role benchmark` : "Appears when a candidate is scored"}</p></div></div>
          {skills.map(([name, value, bench]) => (
            <div className="d-skill" key={name}>
              <div><span>{name}</span><b>{value}</b></div>
              <span className="d-track" style={{ display: "block" }}><i style={{ width: `${value}%` }} />{bench != null && <u style={{ left: `${bench}%` }} />}</span>
            </div>
          ))}
          {!skills.length && <p className="d-empty">Skill scores show up here once an evaluation is saved.</p>}
          {skills.length > 0 && <div className="d-legend"><span><i />Candidate</span><span><u />Role benchmark</span></div>}
          {summary && <div className="d-ai"><b><Sparkles size={14} />AI summary</b>{summary} <em>Decision support only.</em></div>}
        </article>
      </section>
    </div>
  );
}