import { useEffect, useState } from "react";
import { BrowserRouter, NavLink, Routes, Route, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, BriefcaseBusiness, ClipboardCheck, Users, Mail, ScanLine,
  FileBarChart, GitCompareArrows, ChartNoAxesCombined, Lightbulb, UserRoundCog,
  History, Settings, Search, Bell, HelpCircle, ChevronDown, PanelLeftClose,
  Menu, X, Sparkles, Check, LogOut
} from "lucide-react";
import Dashboard from "../features/dashboard/Dashboard";
import Login from "../features/auth/Login";
import { AuthProvider } from "../features/auth/AuthProvider";
import { useAuth } from "../features/auth/authContext";
import { DashboardProvider } from "../features/dashboard/DashboardData";
import { useDashboard } from "../features/dashboard/dashboardContext";
import ManagementPages from "../features/management/ManagementPages";
import RequireAuth from "../features/auth/RequireAuth";
import JoinTeamPage from "../features/team/JoinTeamPage";
import NotificationPopover from "../features/notifications/NotificationPopover";
import useNotifications from "../features/notifications/useNotifications";
import { notificationLabel } from "../features/notifications/notificationsApi";
import "./app.css";
import "./theme.css";

const navigation = [
  { section: "OVERVIEW", items: [{ label: "Dashboard", path: "/", icon: LayoutDashboard }] },
  { section: "RECRUITMENT", items: [
    { label: "Jobs", path: "/jobs", icon: BriefcaseBusiness },
    { label: "Assessments", path: "/assessments", icon: ClipboardCheck },
    { label: "Candidates", path: "/candidates", icon: Users, count: 8 },
    { label: "Invitations", path: "/invitations", icon: Mail },
  ]},
  { section: "EVALUATION", items: [
    { label: "Evaluation Center", path: "/evaluations", icon: ScanLine, count: 4 },
    { label: "Performance Reports", path: "/reports", icon: FileBarChart },
    { label: "Candidate Comparison", path: "/comparison", icon: GitCompareArrows },
  ]},
  { section: "INSIGHTS", items: [
    { label: "Analytics", path: "/analytics", icon: ChartNoAxesCombined },
    { label: "Skill Insights", path: "/skill-insights", icon: Lightbulb },
  ]},
  { section: "MANAGEMENT", items: [
    { label: "Team Members", path: "/team", icon: UserRoundCog },
    { label: "Activity Logs", path: "/activity", icon: History },
  ]},
  { section: "PREFERENCES", items: [{ label: "Settings", path: "/settings", icon: Settings }] },
];

const pageTitles = Object.fromEntries(navigation.flatMap(group => group.items.map(item => [item.path, item.label])));

const ROLE_LABEL = { owner: "Owner", admin: "Admin", recruiter: "Recruiter", hiring_manager: "Hiring Manager", technical_reviewer: "Technical Reviewer" };
const initialsOf = name => (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join("");

function useIdentity() {
  const { session, profile, org, role } = useAuth();
  return {
    session,
    role,
    orgName: org?.name ?? "TechNova Solutions",
    personName: profile?.full_name ?? (session ? "Account" : "John Doe"),
    personEmail: profile?.email ?? session?.user?.email ?? "john@technova.com",
    roleLabel: ROLE_LABEL[role] ?? "HR Manager",
  };
}

function Sidebar({ open, collapsed, closeMobile, toast }) {
  const { orgName, personName, roleLabel, role } = useIdentity();
  const awaiting = useDashboard().data?.kpis.awaiting ?? 0;
  const visibleNavigation = navigation.map(group => ({
    ...group,
    items: group.items.filter(item => !["/team", "/activity"].includes(item.path) || ["owner", "admin"].includes(role)),
  })).filter(group => group.items.length > 0);
  return (
    <>
      {open && <button className="mobile-overlay" onClick={closeMobile} aria-label="Close navigation" />}
      <aside className={`sidebar ${open ? "sidebar-open" : ""} ${collapsed ? "sidebar-collapsed" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Sparkles size={20} /></div>
          <div className="brand-copy"><strong>SkillProof <span>AI</span></strong><small>HIRING INTELLIGENCE</small></div>
          <button className="icon-button mobile-close" onClick={closeMobile}><X size={19} /></button>
        </div>
        <nav className="nav-scroll">
          {visibleNavigation.map(group => (
            <div className="nav-group" key={group.section}>
              <div className="nav-section-title">{group.section}</div>
              {group.items.map(({ label, path, icon: Icon, count }) => (
                <NavLink to={path} end={path === "/"} key={path} onClick={closeMobile}
                  className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} title={collapsed ? label : undefined}>
                  <Icon size={18} /><span>{label}</span>{count && <b className="nav-count">{count}</b>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="assist"><b><Sparkles size={14} />AI assist</b>{awaiting > 0 ? `${awaiting} report${awaiting === 1 ? " is" : "s are"} ready for your review.` : "You’re all caught up."}{awaiting > 0 && <><br /><button onClick={() => toast("Opening Evaluation Center")}>Review now</button></>}</div>
        <div className="sidebar-profile">
          <div className="company-avatar">{initialsOf(orgName)}</div>
          <div className="profile-copy"><strong>{orgName}</strong><span>{personName} · {roleLabel}</span></div>
          <ChevronDown size={15} />
        </div>
      </aside>
    </>
  );
}

function Topbar({ setMobileOpen, collapsed, setCollapsed, toast }) {
  const { session, personName, personEmail } = useIdentity();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const location = useLocation();
  const title = pageTitles[location.pathname] || "Dashboard";
  const notifications = useNotifications(session?.user?.id, item => {
    toast(`New notification: ${item.title || notificationLabel(item.type)}`);
  });

  useEffect(() => {
    const handler = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault(); setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const action = message => { toast(message); setProfileOpen(false); setNotificationsOpen(false); };

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <button className="icon-button desktop-collapse" onClick={() => setCollapsed(!collapsed)} title="Collapse sidebar">
            {collapsed ? <Menu size={20} /> : <PanelLeftClose size={20} />}
          </button>
          <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)}><Menu size={21} /></button>
          <div className="breadcrumb"><span>Workspace</span><b>/</b>{title}</div>
        </div>
        <button className="global-search" onClick={() => setSearchOpen(true)}>
          <Search size={16} /><span>Search jobs, candidates, reports...</span><kbd>Ctrl K</kbd>
        </button>
        <div className="topbar-actions">
          <button className="icon-button" title="Help" onClick={() => action("Opening the help center")}><HelpCircle size={19} /></button>
          <div className="popover-anchor">
            <button className={`icon-button notification-button ${notificationsOpen ? "pressed" : ""}`} aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => { setNotificationsOpen(!notificationsOpen); setProfileOpen(false); }}>
              <Bell size={19} />{notifications.unreadCount > 0 && <i />}
            </button>
            <NotificationPopover open={notificationsOpen} onClose={() => setNotificationsOpen(false)} toast={toast} {...notifications}/>
          </div>
          <div className="popover-anchor">
            <button className="top-profile" onClick={() => { setProfileOpen(!profileOpen); setNotificationsOpen(false); }}>
              <span className="avatar avatar-admin">{initialsOf(personName)}</span><ChevronDown size={14} />
            </button>
            {profileOpen && <div className="popover profile-menu">
              <div className="profile-menu-head"><span className="avatar avatar-admin">{initialsOf(personName)}</span><div><strong>{personName}</strong><small>{personEmail}</small></div></div>
              {[["My Profile", Users], ["Account Settings", Settings], ["Workspace Settings", BriefcaseBusiness], ["Help Center", HelpCircle]].map(([label, Icon]) =>
                <button key={label} onClick={() => action(`${label} opened`)}><Icon size={16} />{label}</button>)}
              <button className="sign-out" onClick={() => session ? (signOut(), action("Signed out")) : navigate("/login")}><LogOut size={16} />{session ? "Sign Out" : "Sign In"}</button>
            </div>}
          </div>
        </div>
      </header>
      {searchOpen && <SearchModal close={() => setSearchOpen(false)} />}
    </>
  );
}

function SearchModal({ close }) {
  const [query, setQuery] = useState("");
  const results = [
    ["Junior React Developer", "Job", "/jobs"], ["Ayesha Khan", "Candidate", "/candidates"],
    ["React Fundamentals", "Assessment", "/assessments"], ["Candidate Performance Report", "Report", "/reports"],
  ].filter(item => item[0].toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <div className="command-modal" onMouseDown={event => event.stopPropagation()}>
        <div className="command-input"><Search size={18} /><input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search anything..." /><button onClick={close}>ESC</button></div>
        <div className="command-label">QUICK RESULTS</div>
        {results.map(([name, type, path]) => <NavLink to={path} key={name} onClick={close} className="command-result"><span className="command-icon"><Search size={15} /></span><div><strong>{name}</strong><small>{type}</small></div><span>↵</span></NavLink>)}
      </div>
    </div>
  );
}

function Toast({ message }) {
  if (!message) return null;
  return <div className="toast"><Check size={16} /><span>{message}</span></div>;
}

function Shell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const toast = message => { setToastMessage(message); window.clearTimeout(window.skillproofToast); window.skillproofToast = window.setTimeout(() => setToastMessage(""), 2600); };
  return (
    <div className={`app-shell ${collapsed ? "is-collapsed" : ""}`}>
      <Sidebar open={mobileOpen} collapsed={collapsed} setCollapsed={setCollapsed} closeMobile={() => setMobileOpen(false)} toast={toast} />
      <main className="main-area">
        <Topbar setMobileOpen={setMobileOpen} collapsed={collapsed} setCollapsed={setCollapsed} toast={toast} />
        <div className="page-content">
          <Routes>
            <Route path="/" element={<Dashboard toast={toast} />} />
            <Route path="/team" element={<RequireAuth roles={["owner", "admin"]}><ManagementPages toast={toast}/></RequireAuth>} />
            <Route path="/activity" element={<RequireAuth roles={["owner", "admin"]}><ManagementPages toast={toast}/></RequireAuth>} />
            <Route path="/settings" element={<RequireAuth><ManagementPages toast={toast}/></RequireAuth>} />
            <Route path="*" element={<ManagementPages toast={toast} />} />
          </Routes>
        </div>
      </main>
      <Toast message={toastMessage} />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <DashboardProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/join/:token" element={<JoinTeamPage/>}/>
            <Route path="*" element={<Shell />} />
          </Routes>
        </DashboardProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}