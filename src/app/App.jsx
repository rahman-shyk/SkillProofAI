<<<<<<< HEAD
import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, NavLink, Routes, Route, useLocation, useNavigate } from "react-router-dom";
=======
import { useEffect, useState } from "react";
import { BrowserRouter, NavLink, Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
>>>>>>> b1dc2fe03d4fd0d1a7a142410de2d588a150709c
import {
  LayoutDashboard, BriefcaseBusiness, ClipboardCheck, Users, Mail, ScanLine,
  FileBarChart, GitCompareArrows, ChartNoAxesCombined, Lightbulb, UserRoundCog,
  History, Settings, Search, Bell, HelpCircle, ChevronDown, PanelLeftClose,
  Menu, X, Sparkles, Check, LogOut
} from "lucide-react";
import Dashboard from "../features/dashboard/Dashboard";
import Login from "../features/auth/Login";
import ForgotPassword from "../features/auth/ForgotPassword";
import ResetPassword from "../features/auth/ResetPassword";
import RequireAuth, { FullPageSpinner } from "../features/auth/RequireAuth";
import ConsentGate from "../features/auth/ConsentGate";
import { InvitationPage, LegalPageNotFound, PrivacyPage, TermsPage } from "../features/auth/PublicPages";
import CandidateLayout from "../features/candidate-portal/CandidateLayout";
import InviteLandingPage from "../features/candidate-portal/InviteLandingPage";
import { AuthProvider } from "../features/auth/AuthProvider";
import { useAuth } from "../features/auth/authContext";
import { DashboardProvider } from "../features/dashboard/DashboardData";
import { useDashboard } from "../features/dashboard/dashboardContext";
<<<<<<< HEAD
import PageSkeleton from "./PageSkeleton";
=======
import ManagementPages from "../features/management/ManagementPages";
import JobsPage from "../features/jobs/JobsPage";
import JobFormPage from "../features/jobs/JobFormPage";
import JobDetailPage from "../features/jobs/JobDetailPage";
import AssessmentsPage from "../features/assessments/AssessmentsPage";
import AssessmentEditorPage from "../features/assessments/AssessmentEditorPage";
import AssessmentPreviewPage from "../features/assessments/AssessmentPreviewPage";
import CandidatesPage from "../features/candidates/CandidatesPage";
import InvitationsPage from "../features/invitations/InvitationsPage";
import EvaluationCenterPage from "../features/evaluations/EvaluationCenterPage";
import ReportPage from "../features/evaluations/ReportPage";
import ComparisonPage from "../features/comparison/ComparisonPage";
import AnalyticsPage from "../features/analytics/AnalyticsPage";
import SkillInsightsPage from "../features/analytics/SkillInsightsPage";
import NotificationPopover from "../features/notifications/NotificationPopover";
import useNotifications from "../features/notifications/useNotifications";
import { notificationLabel } from "../features/notifications/notificationsApi";
>>>>>>> b1dc2fe03d4fd0d1a7a142410de2d588a150709c
import "./app.css";
import "./theme.css";
import "./ui.css";
import "../features/candidate-portal/candidate-portal.css";
import "../features/evaluations/evaluations.css";
import "../features/comparison/comparison.css";
import "../features/feedback/feedback.css";
import "../features/analytics/analytics.css";

const ManagementPages = lazy(() => import("../features/management/ManagementPages"));

const navigation = [
  { section: "OVERVIEW", items: [{ label: "Dashboard", path: "/", icon: LayoutDashboard }] },
  { section: "RECRUITMENT", items: [
    { label: "Jobs", path: "/jobs", icon: BriefcaseBusiness },
    { label: "Assessments", path: "/assessments", icon: ClipboardCheck },
    { label: "Candidates", path: "/candidates", icon: Users },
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
const JOB_WRITER_ROLES = ["owner", "admin", "recruiter"];
const ASSESSMENT_WRITER_ROLES = ["owner", "admin", "recruiter"];
const REVIEWER_ROLES = ["owner", "admin", "recruiter", "hiring_manager", "technical_reviewer"];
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

function Sidebar({ open, collapsed, closeMobile }) {
  const { orgName, personName, roleLabel, role } = useIdentity();
  const dashboard = useDashboard();
  const awaiting = dashboard.data?.kpis.awaiting ?? 0;
  const navigate = useNavigate();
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
              {group.items.map(({ label, path, icon: Icon, count }) => {
                const dynamicCount = label === "Candidates" ? dashboard.data?.kpis.totalCandidates
                  : label === "Invitations" ? dashboard.data?.kpis.pending
                    : label === "Evaluation Center" ? awaiting
                      : count;
                return <NavLink to={path} end={path === "/"} key={path} onClick={closeMobile}
                  className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`} title={collapsed ? label : undefined}>
                  <Icon size={18} /><span>{label}</span>{dynamicCount != null && <b className="nav-count">{dynamicCount}</b>}
                </NavLink>;
              })}
            </div>
          ))}
        </nav>
        <div className="assist"><b><Sparkles size={14} />AI assist</b>{awaiting > 0 ? `${awaiting} report${awaiting === 1 ? " is" : "s are"} ready for your review.` : "You’re all caught up."}{awaiting > 0 && <><br /><button onClick={() => navigate("/evaluations")}>Review now</button></>}</div>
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
  const title = pageTitles[location.pathname] || (location.pathname.startsWith("/reports/") ? "Performance Reports" : "Dashboard");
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
              <button className="sign-out" onClick={async () => {
                if (!session) { navigate("/login"); return; }
                try { await signOut(); action("Signed out"); }
                catch { action("Could not sign out. Please try again."); }
              }}><LogOut size={16}/>{session ? "Sign Out" : "Sign In"}</button>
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
  return <ConsentGate>
    <div className={`app-shell ${collapsed ? "is-collapsed" : ""}`}>
      <Sidebar open={mobileOpen} collapsed={collapsed} setCollapsed={setCollapsed} closeMobile={() => setMobileOpen(false)} />
      <main className="main-area">
        <Topbar setMobileOpen={setMobileOpen} collapsed={collapsed} setCollapsed={setCollapsed} toast={toast} />
        <div className="page-content">
          <Routes>
            <Route path="/" element={<Dashboard toast={toast} />} />
<<<<<<< HEAD
            <Route path="*" element={<Suspense fallback={<PageSkeleton/>}><ManagementPages toast={toast}/></Suspense>} />
=======
            <Route path="/jobs" element={<JobsPage toast={toast} />} />
            <Route path="/jobs/new" element={<RequireAuth roles={JOB_WRITER_ROLES}><JobFormPage toast={toast} /></RequireAuth>} />
            <Route path="/jobs/:jobId/edit" element={<RequireAuth roles={JOB_WRITER_ROLES}><JobFormPage toast={toast} /></RequireAuth>} />
            <Route path="/jobs/:jobId" element={<JobDetailPage toast={toast} />} />
            <Route path="/assessments" element={<AssessmentsPage toast={toast} />} />
            <Route path="/assessments/new" element={<RequireAuth roles={ASSESSMENT_WRITER_ROLES}><AssessmentEditorPage toast={toast} creatingNew /></RequireAuth>} />
            <Route path="/assessments/:assessmentId/preview" element={<AssessmentPreviewPage />} />
            <Route path="/assessments/:assessmentId" element={<AssessmentEditorPage toast={toast} />} />
            <Route path="/candidates" element={<CandidatesPage toast={toast} />} />
            <Route path="/candidates/:candidateId" element={<CandidatesPage toast={toast} />} />
            <Route path="/invitations" element={<InvitationsPage toast={toast} />} />
            <Route path="/evaluations" element={<RequireAuth roles={REVIEWER_ROLES}><EvaluationCenterPage toast={toast} /></RequireAuth>} />
            <Route path="/reports" element={<RequireAuth roles={REVIEWER_ROLES}><EvaluationCenterPage toast={toast} reports /></RequireAuth>} />
            <Route path="/reports/:applicationId" element={<RequireAuth roles={REVIEWER_ROLES}><ReportPage toast={toast} /></RequireAuth>} />
            <Route path="/comparison" element={<RequireAuth roles={REVIEWER_ROLES}><ComparisonPage toast={toast} /></RequireAuth>} />
            <Route path="/analytics" element={<RequireAuth roles={REVIEWER_ROLES}><AnalyticsPage toast={toast} /></RequireAuth>} />
            <Route path="/skill-insights" element={<RequireAuth roles={REVIEWER_ROLES}><SkillInsightsPage /></RequireAuth>} />
            <Route path="/team" element={<RequireAuth roles={["owner", "admin"]}><ManagementPages toast={toast}/></RequireAuth>} />
            <Route path="/activity" element={<RequireAuth roles={["owner", "admin"]}><ManagementPages toast={toast}/></RequireAuth>} />
            <Route path="/settings" element={<RequireAuth><ManagementPages toast={toast}/></RequireAuth>} />
            <Route path="*" element={<ManagementPages toast={toast} />} />
>>>>>>> b1dc2fe03d4fd0d1a7a142410de2d588a150709c
          </Routes>
        </div>
      </main>
      <Toast message={toastMessage} />
    </div>
  </ConsentGate>;
}

function HomeRoute() {
  const { loading, session, profile } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (session && profile?.account_type === "candidate") return <Navigate to="/candidate" replace />;
  return <Shell />;
}

function CompanyRouter() {
  const location = useLocation();
  if (location.pathname === "/") return <HomeRoute />;
  return <RequireAuth accountType="company_user"><Shell /></RequireAuth>;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <DashboardProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/invite/:token" element={<InviteLandingPage />} />
            <Route path="/join/:token" element={<InvitationPage joining />} />
            <Route path="/legal/terms" element={<TermsPage />} />
            <Route path="/legal/privacy" element={<PrivacyPage />} />
            <Route path="/legal/*" element={<LegalPageNotFound />} />
            <Route path="/candidate/*" element={<CandidateLayout />} />
            <Route path="/*" element={<CompanyRouter />} />
          </Routes>
        </DashboardProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}