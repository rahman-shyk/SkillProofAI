import {
  ArrowUpRight, ArrowDownRight, BriefcaseBusiness, Users, ClipboardCheck, Clock3,
  ChartNoAxesColumnIncreasing, CircleAlert, CheckCircle2, Plus, Download, CalendarDays,
  MoreHorizontal
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis
} from "recharts";
import { candidates, jobs } from "../../data/mockData";

const stats = [
  { label: "Active Jobs", value: "12", change: "+2 this month", trend: "up", icon: BriefcaseBusiness },
  { label: "Total Candidates", value: "248", change: "+18 this week", trend: "up", icon: Users },
  { label: "Assessments Completed", value: "184", change: "+12.5%", trend: "up", icon: ClipboardCheck },
  { label: "Pending Evaluations", value: "8", change: "Requires attention", trend: "warn", icon: Clock3 },
  { label: "Average Candidate Score", value: "78.5%", change: "+4.2%", trend: "up", icon: ChartNoAxesColumnIncreasing },
  { label: "Hiring Conversion", value: "24%", change: "+3.1%", trend: "up", icon: ArrowUpRight },
];

const trendData = [
  { month: "Jul", completed: 88, average: 68 }, { month: "Aug", completed: 112, average: 71 },
  { month: "Sep", completed: 98, average: 70 }, { month: "Oct", completed: 146, average: 74 },
  { month: "Nov", completed: 154, average: 76 }, { month: "Dec", completed: 184, average: 79 },
];

const pipeline = [
  ["Applied", 248], ["Invited", 204], ["Started", 176], ["Completed", 184],
  ["Evaluated", 142], ["Shortlisted", 64], ["Rejected", 38],
];

export default function Dashboard({ toast }) {
  return (
    <>
      <section className="page-header">
        <div><p className="eyebrow">THURSDAY, DECEMBER 10</p><h1>Good morning, John <span>👋</span></h1><p>Here's what's happening with your hiring pipeline today.</p></div>
        <div className="header-actions"><button className="secondary-button" onClick={() => toast("Report export prepared")}><Download size={16} />Export report</button><button className="primary-button" onClick={() => toast("Create Job form opened")}><Plus size={17} />Create Job</button></div>
      </section>

      <section className="stats-grid six-stats">
        {stats.map(({ label, value, change, trend, icon: Icon }) => (
          <article className="stat-card" key={label}>
            <div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon size={17} /></span></div>
            <strong className="stat-value">{value}</strong>
            <span className={`stat-change ${trend === "warn" ? "warning" : ""}`}>
              {trend === "up" ? <ArrowUpRight size={13} /> : trend === "warn" ? <CircleAlert size={13} /> : <ArrowDownRight size={13} />}{change}
            </span>
          </article>
        ))}
      </section>

      <section className="analytics-grid">
        <article className="panel pipeline-panel">
          <div className="panel-heading"><div><h2>Candidate pipeline</h2><p>Distribution across every hiring stage</p></div><button className="date-button" onClick={() => toast("Date range selector opened")}><CalendarDays size={14} />Last 30 days</button></div>
          <div className="pipeline-list">{pipeline.map(([label, value], index) => (
            <div className="pipeline-row" key={label}><span>{label}</span><div className="pipeline-track"><i style={{ width: `${Math.max(16, value / 248 * 100)}%`, opacity: 1 - index * 0.09 }} /></div><strong>{value}</strong></div>
          ))}</div>
        </article>
        <article className="panel trend-panel">
          <div className="panel-heading"><div><h2>Assessment performance</h2><p>Completed assessments and average score</p></div><div className="chart-legend"><span><i className="blue-dot" />Completed</span><span><i className="navy-dot" />Avg. score</span></div></div>
          <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trendData} margin={{ top: 8, right: 4, left: -22, bottom: 0 }}>
              <defs><linearGradient id="completed" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#315fea" stopOpacity={0.18}/><stop offset="95%" stopColor="#315fea" stopOpacity={0}/></linearGradient></defs>
              <CartesianGrid stroke="#edf0f5" vertical={false}/><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fontSize:10, fill:"#8b96a8"}}/><YAxis axisLine={false} tickLine={false} tick={{fontSize:10, fill:"#8b96a8"}}/><Tooltip contentStyle={{border:"1px solid #e8ecf3", borderRadius:8, fontSize:11}}/>
              <Area type="monotone" dataKey="completed" stroke="#315fea" strokeWidth={2} fill="url(#completed)"/><Area type="monotone" dataKey="average" stroke="#14233f" strokeWidth={2} fill="transparent"/>
            </AreaChart>
          </ResponsiveContainer></div>
        </article>
      </section>

      <section className="dashboard-bottom">
        <article className="panel candidates-panel">
          <div className="panel-heading"><div><h2>Recent candidates</h2><p>Latest assessment results</p></div><button className="text-button" onClick={() => toast("Showing all candidates")}>View all <ArrowUpRight size={15}/></button></div>
          <div className="table-wrap"><table><thead><tr><th>Candidate</th><th>Applied position</th><th>Score</th><th>Status</th><th></th></tr></thead><tbody>
            {candidates.slice(0, 4).map(candidate => <tr key={candidate.name}><td><div className="candidate-cell"><span className="avatar">{candidate.initials}</span><div><strong>{candidate.name}</strong><small>{candidate.email}</small></div></div></td><td>{candidate.role}</td><td><strong className="score">{candidate.score}%</strong></td><td><span className={`status ${candidate.status === "Completed" ? "status-green" : candidate.status === "Shortlisted" ? "status-blue" : "status-orange"}`}>{candidate.status}</span></td><td><button className="table-menu" onClick={() => toast(`Actions opened for ${candidate.name}`)}><MoreHorizontal size={16}/></button></td></tr>)}
          </tbody></table></div>
        </article>
        <article className="panel active-jobs">
          <div className="panel-heading"><div><h2>Active jobs</h2><p>Recently published positions</p></div></div>
          <div className="job-mini-list">{jobs.slice(0, 3).map(job => <button key={job.title} onClick={() => toast(`${job.title} opened`)}><span className="job-mini-icon"><BriefcaseBusiness size={16}/></span><div><strong>{job.title}</strong><small>{job.applicants} applicants · {job.department}</small></div><span className={`status ${job.status === "Active" ? "status-green" : "status-orange"}`}>{job.status}</span></button>)}</div>
        </article>
      </section>

      <section className="bottom-grid">
        <article className="panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>Latest workspace updates</p></div></div><div className="activity-list">
          {[["purple","A new candidate applied","Ayesha Khan applied for React Developer","12 minutes"],["green","Assessment completed","Hamza Ahmed submitted an assessment","1 hour"],["orange","Review pending","Ayesha Khan needs an evaluation","3 hours"],["blue","Job published","Junior React Developer is now live","Yesterday"]].map(([tone,title,copy,time]) => <div className="activity-item" key={title}><span className={`activity-icon ${tone}`}>{tone === "purple" ? <Users size={15}/> : tone === "green" ? <CheckCircle2 size={15}/> : tone === "orange" ? <CircleAlert size={15}/> : <BriefcaseBusiness size={15}/>}</span><div><strong>{title}</strong><p>{copy}</p></div><small>{time} ago</small></div>)}
        </div></article>
        <article className="panel"><div className="panel-heading"><div><h2>Pending actions</h2><p>Items requiring attention</p></div><span className="action-count">6</span></div><div className="pending-list">
          {[["8 assessments waiting for review","Evaluation Center"],["3 invitations expire soon","Invitations"],["2 jobs need assessments","Jobs"]].map(([label,link]) => <button key={label} onClick={() => toast(`${link} opened`)}><span className="pending-dot"/><div><strong>{label}</strong><small>{link}</small></div><ArrowUpRight size={15}/></button>)}
        </div></article>
      </section>
    </>
  );
}
