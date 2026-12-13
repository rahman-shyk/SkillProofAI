import { useLocation } from "react-router-dom";
import { useState } from "react";
import {
  Plus, Search, Download, Sparkles, MoreHorizontal, SlidersHorizontal
} from "lucide-react";
import { useAuth } from "../auth/authContext";

const titles = {
  "/assessments": ["Assessments", "Create and manage practical skill assessments.", "Create Assessment"],
  "/team": ["Team Members", "Manage your organization's hiring team.", "Invite Member"],
  "/activity": ["Activity Logs", "Track important actions and changes within your workspace.", "Export Logs"],
  "/settings": ["Settings", "Configure your workspace, profile, and account preferences.", "Save Changes"],
};
function Header({ page, toast }) {
  const [title, subtitle, action] = titles[page] || ["Dashboard", "Explore your workspace.", "Create"];
  return <section className="page-header"><div><p className="eyebrow">TECHNOVA SOLUTIONS</p><h1>{title}</h1><p>{subtitle}</p></div><div className="header-actions">
    {["/reports","/activity"].includes(page) && <button className="secondary-button" onClick={() => toast("Report export prepared")}><Download size={16}/>Export</button>}
    <button className="primary-button" onClick={() => toast(`${action} opened`)}>{["/team","/invitations","/candidates","/jobs","/assessments"].includes(page) ? <Plus size={17}/> : <Sparkles size={17}/>} {action}</button>
  </div></section>;
}

function SearchFilter({ placeholder = "Search...", toast }) {
  return <div className="toolbar"><label className="search-input"><Search size={16}/><input placeholder={placeholder}/></label><button className="filter-button" onClick={() => toast("Filters opened")}><SlidersHorizontal size={16}/>Filters</button></div>;
}

function ManagementContent({ toast, page }) {
  if (page === "/team") return <Team toast={toast}/>;
  if (page === "/activity") return <Activity toast={toast}/>;
  if (page === "/settings") return <Settings toast={toast}/>;
  return null;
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
