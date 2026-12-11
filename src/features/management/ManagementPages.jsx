import { useLocation } from "react-router-dom";
import { useState } from "react";
import {
  Plus, Search, Download, Sparkles, Copy, RotateCcw, MoreHorizontal,
  Users, ClipboardCheck, Clock3,
  SlidersHorizontal, ChevronLeft, ChevronRight
} from "lucide-react";
import { Area, AreaChart, BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { candidates, assessments, invitations } from "../../data/mockData";
import { useAuth } from "../auth/authContext";

const titles = {
  "/assessments": ["Assessments", "Create and manage practical skill assessments.", "Create Assessment"],
  "/candidates": ["Candidates", "Discover, organize, and evaluate your candidate pool.", "Add Candidate"],
  "/invitations": ["Candidate Invitations", "Manage assessment invitations and monitor candidate responses.", "Send Invitation"],
  "/evaluations": ["Evaluation Center", "Review candidate submissions and AI-assisted assessment results.", "Review Queue"],
  "/reports": ["Performance Reports", "Explore candidate performance and assessment insights.", "Generate Report"],
  "/comparison": ["Candidate Comparison", "Compare candidate performance side by side.", "Add Candidates"],
  "/analytics": ["Recruitment Analytics", "Understand your hiring performance through data.", "Export Report"],
  "/skill-insights": ["Skill Insights", "Understand technical strengths and skill gaps across candidates.", "Export Insights"],
  "/team": ["Team Members", "Manage your organization's hiring team.", "Invite Member"],
  "/activity": ["Activity Logs", "Track important actions and changes within your workspace.", "Export Logs"],
  "/settings": ["Settings", "Configure your workspace, profile, and account preferences.", "Save Changes"],
};
const AI_SCORE_PAGES = ["/candidates", "/evaluations", "/reports", "/comparison", "/skill-insights"];

function Header({ page, toast }) {
  const [title, subtitle, action] = titles[page] || ["Dashboard", "Explore your workspace.", "Create"];
  return <section className={`page-header ${AI_SCORE_PAGES.includes(page) ? "has-ai-note" : ""}`}><div><p className="eyebrow">TECHNOVA SOLUTIONS</p><h1>{title}</h1><p>{subtitle}</p></div><div className="header-actions">
    {["/reports","/analytics","/skill-insights","/activity"].includes(page) && <button className="secondary-button" onClick={() => toast("Report export prepared")}><Download size={16}/>Export</button>}
    <button className="primary-button" onClick={() => toast(`${action} opened`)}>{["/team","/invitations","/candidates","/jobs","/assessments"].includes(page) ? <Plus size={17}/> : <Sparkles size={17}/>} {action}</button>
  </div>{AI_SCORE_PAGES.includes(page) && <p className="ai-decision-note">AI scores and summaries are decision support only. A human makes every hiring decision.</p>}</section>;
}

function SearchFilter({ placeholder = "Search...", toast }) {
  return <div className="toolbar"><label className="search-input"><Search size={16}/><input placeholder={placeholder}/></label><button className="filter-button" onClick={() => toast("Filters opened")}><SlidersHorizontal size={16}/>Filters</button></div>;
}

function Assessments({ toast }) {
  return <><SearchFilter placeholder="Search assessments..." toast={toast}/><div className="assessment-grid">{assessments.map(a => <article className="assessment-card" key={a.title}><div className={`assessment-art ${a.tone}`}><ClipboardCheck size={22}/><span>{a.tasks} tasks</span></div><div className="assessment-body"><div className="assessment-title"><div><h3>{a.title}</h3><p>{a.job}</p></div><button className="table-menu" onClick={() => toast(`Actions opened for ${a.title}`)}><MoreHorizontal size={16}/></button></div><div className="skill-list">{a.skills.map(s => <span key={s}>{s}</span>)}</div><div className="assessment-meta"><span><Clock3 size={14}/>{a.duration}</span><span><Users size={14}/>{a.assigned} assigned</span></div><div className="completion-label"><span>Completion</span><strong>{a.completion}%</strong></div><div className="completion-track"><i style={{width:`${a.completion}%`}}/></div><div className="assessment-footer"><span className={`status ${a.status === "Published" ? "status-green" : "status-orange"}`}>{a.status}</span><small>Updated {a.updated}</small></div></div></article>)}</div></>;
}

function Candidates({ toast }) {
  const [selected,setSelected]=useState([]);
  const toggle=name=>setSelected(s=>s.includes(name)?s.filter(n=>n!==name):[...s,name]);
  return <><SearchFilter placeholder="Search candidates..." toast={toast}/>{selected.length>0&&<div className="bulk-toolbar"><strong>{selected.length} selected</strong><button onClick={()=>toast("Candidates shortlisted")}>Shortlist</button><button onClick={()=>toast("Export prepared")}>Export</button><button onClick={()=>setSelected([])}>Clear</button></div>}<article className="panel"><div className="table-wrap"><table><thead><tr><th><input type="checkbox" onChange={e=>setSelected(e.target.checked?candidates.map(c=>c.name):[])}/></th><th>Candidate</th><th>Email</th><th>Applied position</th><th>Skills</th><th>Experience</th><th>Status</th><th>Score</th><th>Applied</th><th></th></tr></thead><tbody>{candidates.map(c=><tr key={c.name}><td><input type="checkbox" checked={selected.includes(c.name)} onChange={()=>toggle(c.name)}/></td><td><div className="candidate-cell"><span className="avatar">{c.initials}</span><strong>{c.name}</strong></div></td><td>{c.email}</td><td>{c.role}</td><td><div className="skill-list">{c.skills.slice(0,2).map(s=><span key={s}>{s}</span>)}</div></td><td>{c.experience}</td><td><span className="status status-blue">{c.status}</span></td><td><strong className="score">{c.score}%</strong></td><td>{c.date}</td><td><button className="table-menu" onClick={()=>toast(`Profile opened for ${c.name}`)}><MoreHorizontal size={16}/></button></td></tr>)}</tbody></table></div><div className="pagination"><span>Showing 1–5 of 248 candidates</span><div><button><ChevronLeft size={15}/></button><button className="current">1</button><button>2</button><button>3</button><button><ChevronRight size={15}/></button></div></div></article></>;
}

function Invitations({ toast }) {
  const stats=[["Total Invitations","248"],["Pending","32"],["Accepted","64"],["Completed","184"],["Expired","16"]];
  return <><section className="mini-stats">{stats.map(([label,value])=><article key={label}><span>{label}</span><strong>{value}</strong></article>)}</section><SearchFilter placeholder="Search invitations..." toast={toast}/><article className="panel"><div className="table-wrap"><table><thead><tr><th>Candidate</th><th>Assessment</th><th>Job position</th><th>Sent</th><th>Expires</th><th>Status</th><th>Actions</th></tr></thead><tbody>{invitations.map(i=><tr key={i.email}><td><div className="candidate-cell"><span className="avatar">{i.name.split(" ").map(n=>n[0]).join("")}</span><div><strong>{i.name}</strong><small>{i.email}</small></div></div></td><td>{i.assessment}</td><td>{i.job}</td><td>{i.sent}</td><td>{i.expires}</td><td><span className={`status status-${i.status.toLowerCase()}`}>{i.status}</span></td><td><div className="row-actions"><button title="Copy link" onClick={()=>toast("Invitation link copied")}><Copy size={15}/></button><button title="Resend" onClick={()=>toast("Invitation resent")}><RotateCcw size={15}/></button><button title="More" onClick={()=>toast(`Actions opened for ${i.name}`)}><MoreHorizontal size={15}/></button></div></td></tr>)}</tbody></table></div></article></>;
}

function EvaluationPages({ toast, page }) {
  if (page === "/reports") return <Reports toast={toast}/>;
  if (page === "/comparison") return <Comparison toast={toast}/>;
  if (page === "/analytics") return <Analytics toast={toast}/>;
  if (page === "/skill-insights") return <SkillInsights toast={toast}/>;
  if (page === "/team") return <Team toast={toast}/>;
  if (page === "/activity") return <Activity toast={toast}/>;
  if (page === "/settings") return <Settings toast={toast}/>;
  return <><section className="mini-stats">{[["Pending","8"],["Processing","5"],["Completed","184"],["Failed","2"]].map(([l,v])=><article key={l}><span>{l}</span><strong>{v}</strong></article>)}</section><SearchFilter placeholder="Search evaluations..." toast={toast}/><article className="panel"><div className="table-wrap"><table><thead><tr><th>Candidate</th><th>Position</th><th>Assessment</th><th>Submitted</th><th>Status</th><th>Score</th><th>Action</th></tr></thead><tbody>{candidates.map(c=><tr key={c.name}><td><div className="candidate-cell"><span className="avatar">{c.initials}</span><strong>{c.name}</strong></div></td><td>{c.role}</td><td>React Fundamentals</td><td>{c.date}</td><td><span className={`status ${c.status==="Completed"?"status-green":"status-orange"}`}>{c.status}</span></td><td><strong className="score">{c.score}%</strong></td><td><button className="review-button" onClick={()=>toast(`Review opened for ${c.name}`)}>Review</button></td></tr>)}</tbody></table></div></article></>;
}

function Reports({ toast }) {
  return <><section className="report-stats"><article><span>Average score</span><strong>78.5%</strong><small className="positive">+4.2% vs last month</small></article><article><span>Highest score</span><strong>92%</strong><small>Ayesha Khan</small></article><article><span>Lowest score</span><strong>61%</strong><small>Usman Tariq</small></article><article><span>Completion rate</span><strong>74%</strong><small className="positive">+8.1% this month</small></article></section><section className="content-grid"><article className="panel"><div className="panel-heading"><div><h2>Skill performance</h2><p>Average score by technical skill</p></div></div><div className="bar-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={[["React",88],["JavaScript",82],["TypeScript",76],["CSS",79],["Node.js",71],["SQL",68]].map(([skill,value])=>({skill,value}))}><CartesianGrid stroke="#edf0f5" vertical={false}/><XAxis dataKey="skill" axisLine={false} tickLine={false} tick={{fontSize:10}}/><YAxis axisLine={false} tickLine={false} tick={{fontSize:10}}/><Tooltip/><Bar dataKey="value" fill="#315fea" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div></article><article className="report-card"><div className="report-profile"><span className="avatar">AK</span><div><h3>Ayesha Khan</h3><p>Junior React Developer</p></div><strong>92%</strong></div><h4>AI-generated feedback</h4><p>Strong understanding of React fundamentals, component design, state management, and responsive UI patterns.</p><div className="feedback-columns"><div><h5>Strengths</h5><span>React Hooks</span><span>State management</span><span>Clean code</span></div><div><h5>Improve</h5><span>Performance</span><span>Testing</span></div></div><button className="primary-button" onClick={()=>toast("Full report opened")}>View full report</button></article></section></>;
}

function Comparison({ toast }) {
  const compare=[candidates[0],candidates[1],candidates[2]];
  return <><section className="comparison-grid">{compare.map((c,i)=><article className="candidate-compare" key={c.name}><div className={`candidate-band band-${i}`}><span className="avatar">{c.initials}</span><button onClick={()=>toast(`${c.name} removed`)}>×</button></div><h3>{c.name}</h3><p>{c.role}</p><strong className="compare-score">{c.score}%</strong><small>Overall score</small></article>)}<button className="add-candidate" onClick={()=>toast("Candidate search opened")}><Plus size={20}/>Add candidate</button></section><article className="panel"><div className="panel-heading"><h2>Technical skill comparison</h2></div><div className="table-wrap"><table><thead><tr><th>Skill</th>{compare.map(c=><th key={c.name}>{c.name}</th>)}</tr></thead><tbody>{["React","JavaScript","TypeScript","CSS","Testing"].map((skill,i)=><tr key={skill}><td><strong>{skill}</strong></td>{compare.map((c,j)=><td key={c.name}><div className="mini-score"><span><i style={{width:`${Math.max(45,c.score-i*4-j*2)}%`}}/></span><strong>{Math.max(45,c.score-i*4-j*2)}%</strong></div></td>)}</tr>)}</tbody></table></div></article></>;
}

function Analytics() {
  const trend=[{m:"Jul",applications:42,completed:28},{m:"Aug",applications:58,completed:42},{m:"Sep",applications:52,completed:38},{m:"Oct",applications:74,completed:57},{m:"Nov",applications:69,completed:61},{m:"Dec",applications:88,completed:74}];
  return <><section className="mini-stats"><article><span>Application rate</span><strong>248</strong></article><article><span>Avg. completion time</span><strong>68m</strong></article><article><span>Candidate pass rate</span><strong>62%</strong></article><article><span>Time to shortlist</span><strong>4.2d</strong></article></section><section className="analytics-grid"><article className="panel"><div className="panel-heading"><div><h2>Application trends</h2><p>Applications and assessments completed</p></div></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={trend}><CartesianGrid stroke="#edf0f5" vertical={false}/><XAxis dataKey="m" axisLine={false} tickLine={false}/><YAxis axisLine={false} tickLine={false}/><Tooltip/><Area type="monotone" dataKey="applications" stroke="#315fea" fill="#edf3ff"/><Area type="monotone" dataKey="completed" stroke="#14233f" fill="transparent"/></AreaChart></ResponsiveContainer></div></article><article className="panel"><div className="panel-heading"><div><h2>Hiring funnel</h2><p>Candidate conversion by stage</p></div></div><div className="funnel">{[["Applied",248,100],["Invited",204,82],["Completed",184,74],["Evaluated",142,57],["Shortlisted",64,26]].map(([label,v,w])=><div key={label}><span>{label}</span><i style={{width:`${w}%`}}/><strong>{v}</strong></div>)}</div></article></section></>;
}

function SkillInsights() {
  return <><section className="skill-overview">{[["React","92 candidates","88 avg."],["JavaScript","184 candidates","82 avg."],["CSS","156 candidates","79 avg."],["TypeScript","118 candidates","76 avg."],["Node.js","96 candidates","71 avg."]].map(([name,count,score],i)=><article key={name}><div><span className={`skill-rank rank-${i}`}>{i+1}</span><div><h3>{name}</h3><p>{count}</p></div></div><strong>{score}</strong></article>)}</section><section className="analytics-grid"><article className="panel"><div className="panel-heading"><h2>Strongest technical areas</h2></div><div className="bar-chart"><ResponsiveContainer width="100%" height="100%"><BarChart layout="vertical" data={[{skill:"React",score:88},{skill:"JavaScript",score:82},{skill:"CSS",score:79},{skill:"TypeScript",score:76},{skill:"Node.js",score:71}]}><XAxis type="number" hide/><YAxis dataKey="skill" type="category" axisLine={false} tickLine={false} width={70}/><Tooltip/><Bar dataKey="score" fill="#315fea" radius={[0,5,5,0]}/></BarChart></ResponsiveContainer></div></article><article className="panel"><div className="panel-heading"><h2>Skill gaps</h2></div><div className="skill-gaps">{[["Testing","Low proficiency","32%"],["System design","Needs improvement","41%"],["SQL","Needs improvement","48%"]].map(([skill,status,value])=><div key={skill}><span>{skill}</span><strong>{status}</strong><b>{value}</b></div>)}</div></article></section></>;
}

function Team({ toast }) {
  const members=[["John Doe","john@technova.com","Admin","Owner","Today","Active","JD"],["Mariam Noor","mariam@technova.com","Hiring Manager","All jobs","Dec 8","Active","MN"],["Sara Khan","sara@technova.com","Recruiter","Recruitment","Dec 3","Active","SK"],["Ali Raza","ali@technova.com","Reviewer","Evaluations","Dec 1","Pending","AR"]];
  return <><section className="mini-stats"><article><span>Total members</span><strong>12</strong></article><article><span>Active members</span><strong>10</strong></article><article><span>Pending invitations</span><strong>2</strong></article></section><article className="panel"><div className="table-wrap"><table><thead><tr><th>Member</th><th>Email</th><th>Role</th><th>Permissions</th><th>Joined</th><th>Status</th><th></th></tr></thead><tbody>{members.map(m=><tr key={m[0]}><td><div className="candidate-cell"><span className="avatar">{m[6]}</span><strong>{m[0]}</strong></div></td><td>{m[1]}</td><td>{m[2]}</td><td>{m[3]}</td><td>{m[4]}</td><td><span className={`status ${m[5]==="Active"?"status-green":"status-orange"}`}>{m[5]}</span></td><td><button className="table-menu" onClick={()=>toast(`Actions opened for ${m[0]}`)}><MoreHorizontal size={16}/></button></td></tr>)}</tbody></table></div></article></>;
}

function Activity({ toast }) {
  const items=[["John Doe","published a new job","Junior React Developer","Today, 10:42 AM"],["Mariam Noor","shortlisted a candidate","Ayesha Khan","Today, 9:18 AM"],["System","completed AI evaluation","Hamza Ahmed","Yesterday, 5:26 PM"],["John Doe","sent assessment invitations","Frontend Practical","Yesterday, 3:14 PM"]];
  return <><SearchFilter placeholder="Search activity..." toast={toast}/><article className="panel activity-page"><div className="timeline">{items.map((a,i)=><div className="timeline-item" key={a[0]+i}><span className="timeline-dot"/><div className="timeline-content"><p><strong>{a[0]}</strong> {a[1]} <button onClick={()=>toast(`${a[2]} opened`)}>{a[2]}</button></p><small>{a[3]}</small></div></div>)}</div></article></>;
}

function Settings({ toast }) {
  const [tab,setTab]=useState("General");
  const { profile, updateOwnProfile } = useAuth();
  const [values,setValues]=useState(() => ({ full_name:profile?.full_name??"", phone:profile?.phone??"", timezone:profile?.timezone??"" }));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await updateOwnProfile(values);
      toast("Profile saved");
    } catch (reason) {
      setError(reason.message || "Could not save your profile.");
    } finally {
      setBusy(false);
    }
  }

  return <><div className="settings-layout"><aside className="settings-nav">{["General","Profile","Workspace","Notifications","Security","AI Preferences","Billing"].map(t=><button key={t} className={tab===t?"active":""} onClick={()=>setTab(t)}>{t}</button>)}</aside><article className="panel settings-panel">
    {tab==="Profile" ? <form onSubmit={save}>
      <h2>Profile</h2><p>Update the personal details on your account.</p>
      <div className="form-grid">
        <label>Full name<input required value={values.full_name} onChange={event=>setValues(current=>({...current,full_name:event.target.value}))} autoComplete="name"/></label>
        <label>Phone<input type="tel" value={values.phone} onChange={event=>setValues(current=>({...current,phone:event.target.value}))} autoComplete="tel"/></label>
        <label>Time zone<input value={values.timezone} onChange={event=>setValues(current=>({...current,timezone:event.target.value}))} placeholder="e.g. Asia/Karachi"/></label>
      </div>
      {error && <div className="auth-note" role="alert">{error}</div>}
      <button className="primary-button" disabled={busy}>{busy?"Saving…":"Save changes"}</button>
    </form> : <>
      <h2>{tab}</h2><p>Manage your {tab.toLowerCase()} preferences.</p><div className="form-grid"><label>Display name<input defaultValue={profile?.full_name??""}/></label><label>Email address<input readOnly value={profile?.email??""}/></label><label>Time zone<input defaultValue={profile?.timezone??"UTC"}/></label><label>Language<select defaultValue="English"><option>English</option><option>Urdu</option></select></label></div><button className="primary-button" onClick={()=>toast(`${tab} settings saved`)}>Save changes</button>
    </>}
  </article></div></>;
}

export default function ManagementPages({ toast }) {
  const { pathname }=useLocation();
  const collectionPage=["/assessments","/candidates","/invitations"].includes(pathname);
  return <><Header page={pathname} toast={toast}/>
    {pathname === "/assessments" && <Assessments toast={toast}/>}
    {pathname === "/candidates" && <Candidates toast={toast}/>}
    {pathname === "/invitations" && <Invitations toast={toast}/>}
    {!collectionPage && <EvaluationPages toast={toast} page={pathname}/>}
  </>;
}
