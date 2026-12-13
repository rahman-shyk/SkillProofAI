import { useLocation } from "react-router-dom";
import { useState } from "react";
import {
  Plus, Search, Download, Sparkles, MoreHorizontal, SlidersHorizontal
} from "lucide-react";
import { Area, AreaChart, BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "../auth/authContext";

const titles = {
  "/assessments": ["Assessments", "Create and manage practical skill assessments.", "Create Assessment"],
  "/analytics": ["Recruitment Analytics", "Understand your hiring performance through data.", "Export Report"],
  "/skill-insights": ["Skill Insights", "Understand technical strengths and skill gaps across candidates.", "Export Insights"],
  "/team": ["Team Members", "Manage your organization's hiring team.", "Invite Member"],
  "/activity": ["Activity Logs", "Track important actions and changes within your workspace.", "Export Logs"],
  "/settings": ["Settings", "Configure your workspace, profile, and account preferences.", "Save Changes"],
};
const AI_SCORE_PAGES = ["/skill-insights"];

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

function ManagementContent({ toast, page }) {
  if (page === "/analytics") return <Analytics toast={toast}/>;
  if (page === "/skill-insights") return <SkillInsights toast={toast}/>;
  if (page === "/team") return <Team toast={toast}/>;
  if (page === "/activity") return <Activity toast={toast}/>;
  if (page === "/settings") return <Settings toast={toast}/>;
  return null;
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
  return <><Header page={pathname} toast={toast}/><ManagementContent toast={toast} page={pathname}/></>;
}
