import { useState } from "react";
import {
  LayoutDashboard, BriefcaseBusiness, ClipboardCheck, Users,
  FileBarChart, Settings, Search, Bell, Plus, ArrowUpRight,
  Clock3, CheckCircle2, CircleAlert, Menu, X, Sparkles
} from "lucide-react";
import "./app.css";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Jobs", icon: BriefcaseBusiness },
  { label: "Assessments", icon: ClipboardCheck },
  { label: "Candidates", icon: Users },
  { label: "Reports", icon: FileBarChart },
];

const stats = [
  { label: "Active jobs", value: "12", change: "+2 this month", icon: BriefcaseBusiness },
  { label: "Candidates", value: "248", change: "+18 this week", icon: Users },
  { label: "Assessments", value: "36", change: "8 awaiting review", icon: ClipboardCheck },
  { label: "Completed", value: "184", change: "74% completion rate", icon: CheckCircle2 },
];

const candidates = [
  { name: "Ayesha Khan", role: "Junior React Developer", score: 92, status: "Strong match", initials: "AK" },
  { name: "Hamza Ahmed", role: "Frontend Developer", score: 84, status: "Good match", initials: "HA" },
  { name: "Sara Ali", role: "Junior React Developer", score: 76, status: "Good match", initials: "SA" },
  { name: "Usman Tariq", role: "JavaScript Developer", score: 61, status: "Needs review", initials: "UT" },
];

function Sidebar({ active, setActive, open, close }) {
  return (
    <>
      {open && <button className="mobile-overlay" onClick={close} aria-label="Close menu" />}
      <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Sparkles size={21} /></div>
          <div><strong>SkillProof<span> AI</span></strong><small>HIRING INTELLIGENCE</small></div>
          <button className="icon-button mobile-close" onClick={close}><X size={19} /></button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="nav-list">
          {navigation.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-item ${active === label ? "active" : ""}`}
              onClick={() => { setActive(label); close(); }}>
              <Icon size={19} /><span>{label}</span>
              {label === "Candidates" && <span className="nav-count">8</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="workspace-label">PREFERENCES</div>
          <button className="nav-item"><Settings size={19} /><span>Settings</span></button>
          <div className="profile">
            <div className="avatar avatar-admin">JD</div>
            <div className="profile-info"><strong>John Doe</strong><small>Recruiter</small></div>
            <span className="profile-menu">•••</span>
          </div>
        </div>
      </aside>
    </>
  );
}

function Overview() {
  return (
    <>
      <section className="welcome-row">
        <div><p className="eyebrow">YOUR HIRING WORKSPACE</p><h1>Good morning, John <span>👋</span></h1>
          <p className="muted">Here's what's happening with your hiring pipeline.</p></div>
        <button className="primary-button"><Plus size={18} /> Create new job</button>
      </section>

      <section className="stats-grid">
        {stats.map(({ label, value, change, icon: Icon }) => (
          <article className="stat-card" key={label}>
            <div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon size={18} /></span></div>
            <strong className="stat-value">{value}</strong><span className="stat-change">{change}</span>
          </article>
        ))}
      </section>

      <section className="content-grid">
        <article className="panel candidates-panel">
          <div className="panel-heading"><div><h2>Recent candidates</h2><p>Latest candidate assessment results</p></div>
            <button className="text-button">View all <ArrowUpRight size={15} /></button></div>
          <div className="table-wrap"><table><thead><tr><th>Candidate</th><th>Position</th><th>Score</th><th>Status</th></tr></thead>
            <tbody>{candidates.map((candidate) => <tr key={candidate.name}>
              <td><div className="candidate-cell"><div className="avatar">{candidate.initials}</div><strong>{candidate.name}</strong></div></td>
              <td>{candidate.role}</td><td><strong className="score">{candidate.score}%</strong></td>
              <td><span className={`status ${candidate.score >= 85 ? "status-strong" : candidate.score >= 70 ? "status-good" : "status-review"}`}>{candidate.status}</span></td>
            </tr>)}</tbody></table></div>
        </article>

        <article className="panel activity-panel">
          <div className="panel-heading"><div><h2>Hiring activity</h2><p>Your latest updates</p></div></div>
          <div className="activity-list">
            <div className="activity-item"><span className="activity-icon purple"><Users size={17} /></span><div><strong>New candidate applied</strong><p>Ayesha Khan applied for React Developer</p><small><Clock3 size={12} /> 12 minutes ago</small></div></div>
            <div className="activity-item"><span className="activity-icon green"><CheckCircle2 size={17} /></span><div><strong>Assessment completed</strong><p>Hamza Ahmed submitted an assessment</p><small><Clock3 size={12} /> 1 hour ago</small></div></div>
            <div className="activity-item"><span className="activity-icon orange"><CircleAlert size={17} /></span><div><strong>Review pending</strong><p>4 candidate reports need your attention</p><small><Clock3 size={12} /> 3 hours ago</small></div></div>
          </div>
        </article>
      </section>
      <div className="demo-note"><Sparkles size={16} /> Demo dashboard — sample data is displayed until the backend and database are connected.</div>
    </>
  );
}

export default function App() {
  const [active, setActive] = useState("Overview");
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="app-shell">
      <Sidebar active={active} setActive={setActive} open={menuOpen}
        close={() => setMenuOpen(false)} />
      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMenuOpen(true)}><Menu size={21} /></button>
          <div className="breadcrumb">Workspace <span>/</span> {active}</div>
          <div className="topbar-actions">
            <button className="icon-button search-button"><Search size={19} /></button>
            <button className="icon-button notification-button"><Bell size={19} /><i /></button>
            <div className="avatar avatar-admin top-avatar">JD</div>
          </div>
        </header>
        <div className="page-content">
          {active === "Overview" ? <Overview /> : (
            <section className="placeholder-page">
              <div className="placeholder-icon"><Sparkles size={24} /></div>
              <p className="eyebrow">SKILLPROOF AI</p><h1>{active}</h1>
              <p className="muted">This module is part of the project structure and is ready for implementation.</p>
              <button className="primary-button" onClick={() => setActive("Overview")}>Back to overview</button>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
