import { useState } from "react";
import {
  ArrowUpRight, Check, CalendarClock, ClipboardCheck, Download, Eye, FileText, Mail,
  MessageCircle, Plus, Sparkles, MoreHorizontal, Activity
} from "lucide-react";
import { candidates, jobs } from "../../data/mockData";

const stages = [
  ["Applied", 248], ["Invited", 204], ["Started", 176], ["Completed", 148],
  ["Evaluated", 142], ["Shortlisted", 64], ["Hired", 9],
];
const CURRENT = 4;
const skills = [["React", 94, 70], ["JavaScript", 90, 72], ["CSS", 78, 65], ["Git", 66, 60], ["Testing", 52, 68]];
const statusClass = s => `status status-${s.toLowerCase().replace(" ", "-")}`;

export default function Dashboard({ toast }) {
  const [tab, setTab] = useState("candidates");
  const top = candidates[0];
  const [first, ...rest] = top.name.split(" ");
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  return (
    <>
      <header className="d-head">
        <div><small>{today}</small><h1>Hiring overview</h1></div>
        <div className="header-actions">
          <button className="secondary-button" onClick={() => toast("Report export prepared")}><Download size={16} />Export</button>
          <button className="primary-button" onClick={() => toast("Create Job form opened")}><Plus size={17} />Create job</button>
        </div>
      </header>

      <section className="d-grid">
        <article className="d-card d-hero">
          <div className="d-photo">{top.initials}</div>
          <div className="d-hero-body">
            <div className="d-chips"><span className="chip dark"><Sparkles size={12} />Needs your decision</span><span className="chip">{top.status}</span></div>
            <h2 className="d-name">{first}<br /><em>{rest.join(" ")}</em></h2>
            <p className="d-meta">{top.role} · {top.experience} · Assessed {top.date}</p>
            <span className="d-sticker">{top.score}% match</span>
            <div className="d-chips">{top.skills.map(s => <span className="chip ghost" key={s}>{s}</span>)}</div>
            <div className="d-actions">
              <button className="round" aria-label="Email candidate" onClick={() => toast(`Email draft for ${top.name}`)}><Mail size={18} /></button>
              <button className="round" aria-label="Message candidate" onClick={() => toast("Message opened")}><MessageCircle size={18} /></button>
              <button className="primary-button" onClick={() => toast(`Opening report for ${top.name}`)}><FileText size={16} />Open report</button>
            </div>
          </div>
        </article>

        <article className="d-card">
          <div className="d-label">Awaiting review<span className="d-round"><ClipboardCheck size={16} /></span></div>
          <div className="d-big">8</div><div className="d-sub"><b>4</b> waiting over 48 hours</div>
        </article>
        <article className="d-card">
          <div className="d-label">Avg. score<span className="d-bars">{[40, 52, 48, 70, 76, 100].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</span></div>
          <div className="d-big">78.5%</div><div className="d-sub"><b>+4.2 pts</b> vs last month</div>
        </article>
        <article className="d-card d-lime">
          <div className="d-label">Open roles<span className="d-round"><Activity size={16} /></span></div>
          <div className="d-big">12</div><div className="d-sub">42 applicants on Junior React</div>
        </article>
        <article className="d-card d-black">
          <div className="d-label">Next deadline<span className="d-round"><CalendarClock size={16} /></span></div>
          <div className="d-big">16 Dec</div><div className="d-sub"><b>3 invitations</b> expire · Frontend Practical</div>
        </article>
      </section>

      <section className="d-card d-journey">
        <div className="d-jhead"><h2>Hiring journey</h2><span className="chip">Junior React Developer</span><small>Stage {CURRENT + 1} of {stages.length}</small></div>
        <div className="d-steps">
          {stages.map(([name, count], i) => (
            <div key={name} className={`d-step ${i < CURRENT ? "done" : i === CURRENT ? "now" : ""}`}>
              <span className="d-dot">{i < CURRENT ? <Check size={16} /> : i === CURRENT ? <Eye size={16} /> : null}</span>
              <strong>{name}</strong><small>{i === CURRENT ? `${count} · 8 to review` : count}</small>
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
            <button className="text-button" onClick={() => toast("Showing everything")}>View all <ArrowUpRight size={15} /></button>
          </div>
          <div className="table-wrap">
            {tab === "candidates" ? (
              <table><thead><tr><th>Candidate</th><th>Role</th><th>Score</th><th>Status</th><th></th></tr></thead><tbody>
                {candidates.map(c => <tr key={c.name}>
                  <td><div className="candidate-cell"><span className="avatar">{c.initials}</span><div><strong>{c.name}</strong><small>{c.date}</small></div></div></td>
                  <td>{c.role}</td>
                  <td><div className="d-score"><span><i style={{ width: `${c.score}%` }} /></span>{c.score}</div></td>
                  <td><span className={statusClass(c.status)}>{c.status}</span></td>
                  <td><button className="table-menu" onClick={() => toast(`Actions for ${c.name}`)}><MoreHorizontal size={16} /></button></td>
                </tr>)}
              </tbody></table>
            ) : (
              <table><thead><tr><th>Role</th><th>Department</th><th>Applicants</th><th>Assessment</th><th>Status</th></tr></thead><tbody>
                {jobs.map(j => <tr key={j.title}>
                  <td><strong className="table-title">{j.title}</strong></td><td>{j.department}</td><td>{j.applicants}</td><td>{j.assessment}</td>
                  <td><span className={statusClass(j.status)}>{j.status}</span></td>
                </tr>)}
              </tbody></table>
            )}
          </div>
        </article>

        <article className="d-card">
          <div className="panel-heading"><div><h2>Skill breakdown</h2><p>{top.name} vs role benchmark</p></div></div>
          {skills.map(([name, value, bench]) => (
            <div className="d-skill" key={name}>
              <div><span>{name}</span><b>{value}</b></div>
              <span className="d-track" style={{ display: "block" }}><i style={{ width: `${value}%` }} /><u style={{ left: `${bench}%` }} /></span>
            </div>
          ))}
          <div className="d-legend"><span><i />Candidate</span><span><u />Role benchmark</span></div>
          <div className="d-ai"><b><Sparkles size={14} />AI summary</b>Strong component design and state handling. Testing sits below the benchmark, worth probing in interview. Decision support only.</div>
        </article>
      </section>
    </>
  );
}