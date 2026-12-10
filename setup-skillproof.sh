#!/usr/bin/env bash
set -euo pipefail

# SkillProof AI scaffold for the existing Vite + React project.
# Run this script from the project root using Git Bash on Windows.

ROOT="$(pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"

if [[ ! -f "$ROOT/package.json" || ! -f "$ROOT/vite.config.js" ]]; then
  echo "ERROR: Run this script from the SkillProof AI Vite project root."
  echo "Expected package.json and vite.config.js in: $ROOT"
  exit 1
fi

write_file() {
  local target="$1"
  mkdir -p "$(dirname "$target")"
  if [[ -f "$target" ]]; then
    cp "$target" "$target.backup-$STAMP"
    echo "Backed up: $target"
  fi
  cat > "$target"
  echo "Created: $target"
}

echo ""
echo "Scaffolding SkillProof AI in: $ROOT"
echo "Existing files that are replaced will be backed up with: .backup-$STAMP"
echo ""

# -------------------------------------------------------------------
# FRONTEND: keep the existing Vite project at the repository root.
# -------------------------------------------------------------------

mkdir -p \
  src/app \
  src/components/layout \
  src/components/ui \
  src/features/dashboard \
  src/features/jobs \
  src/features/assessments \
  src/features/candidates \
  src/features/reports \
  src/lib \
  src/hooks \
  src/utils \
  src/types \
  backend/src/config \
  backend/src/controllers \
  backend/src/middleware \
  backend/src/routes \
  backend/src/services \
  backend/src/utils \
  backend/database

write_file "src/App.jsx" <<'EOF'
import App from "./app/App";

export default App;
EOF

write_file "src/app/App.jsx" <<'EOF'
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
EOF

write_file "src/app/app.css" <<'EOF'
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap');

:root{font-family:'DM Sans',sans-serif;color:#17243b;background:#f6f8fc;font-synthesis:none;text-rendering:optimizeLegibility}
*{box-sizing:border-box}
body{margin:0;min-width:320px}
button{font:inherit;cursor:pointer}
.app-shell{min-height:100vh}
.sidebar{width:248px;background:#fff;border-right:1px solid #e9edf4;position:fixed;inset:0 auto 0 0;display:flex;flex-direction:column;padding:25px 16px;z-index:5}
.brand{display:flex;align-items:center;gap:11px;padding:0 8px 35px}
.brand-mark{width:39px;height:39px;border-radius:12px;background:#245ce2;color:white;display:grid;place-items:center}
.brand strong{display:block;font:800 18px 'Plus Jakarta Sans',sans-serif;letter-spacing:-.7px}
.brand strong span{color:#3167e8}.brand small{font-size:9px;letter-spacing:1.5px;color:#8994a8;font-weight:700}
.workspace-label{font-size:10px;font-weight:800;letter-spacing:1.25px;color:#9aa4b5;padding:0 12px 12px}
.nav-list{display:grid;gap:5px}
.nav-item{width:100%;display:flex;align-items:center;gap:13px;padding:12px;border:0;border-radius:9px;background:transparent;color:#69758a;text-align:left;font-size:13px;font-weight:600}
.nav-item:hover,.nav-item.active{background:#edf3ff;color:#245ce2}.nav-count{margin-left:auto;background:#dce7ff;color:#245ce2;border-radius:20px;padding:2px 8px;font-size:10px}
.sidebar-bottom{margin-top:auto}.profile{border-top:1px solid #edf0f5;margin-top:18px;padding:18px 5px 0;display:flex;align-items:center;gap:10px}
.avatar{width:34px;height:34px;flex:none;border-radius:50%;background:#e9edff;color:#5369b7;display:grid;place-items:center;font-size:11px;font-weight:800}
.avatar-admin{background:#e8efff;color:#285bd0}.profile-info{display:grid;gap:3px}.profile-info strong{font-size:12px}.profile-info small{font-size:10px;color:#8994a8}.profile-menu{margin-left:auto;color:#8b95a5}
.main-area{margin-left:248px;min-height:100vh}.topbar{height:72px;background:#fff;border-bottom:1px solid #e9edf4;display:flex;align-items:center;justify-content:space-between;padding:0 38px}
.breadcrumb{font-size:12px;color:#7c8799}.breadcrumb span{padding:0 9px;color:#c2c9d4}.topbar-actions{display:flex;align-items:center;gap:18px}
.icon-button{border:0;background:transparent;color:#69758a;display:grid;place-items:center;position:relative;padding:6px}.notification-button i{position:absolute;width:6px;height:6px;border-radius:50%;background:#ed6c66;right:5px;top:5px;border:1px solid white}
.top-avatar{width:32px;height:32px}.page-content{max-width:1450px;margin:auto;padding:38px}
.welcome-row{display:flex;justify-content:space-between;align-items:center;gap:20px;margin-bottom:27px}
.eyebrow{font-size:10px;letter-spacing:1.35px;font-weight:800;color:#8c98ac;margin:0 0 9px}
h1,h2,p{margin-top:0}.welcome-row h1,.placeholder-page h1{font:800 27px 'Plus Jakarta Sans',sans-serif;letter-spacing:-1px;margin:0 0 7px;color:#182640}
.muted{color:#8994a8;font-size:12px;margin:0}.primary-button{border:0;border-radius:8px;background:#2861e8;color:white;padding:11px 16px;display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;box-shadow:0 4px 10px #2861e826}
.primary-button:hover{background:#174fcf}
.stats-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-bottom:20px}
.stat-card,.panel{background:white;border:1px solid #e9edf4;border-radius:12px}
.stat-card{padding:19px}.stat-top{display:flex;justify-content:space-between;align-items:center;color:#7e899c;font-size:11px;font-weight:600}
.stat-icon{width:34px;height:34px;border-radius:9px;background:#edf3ff;color:#3567df;display:grid;place-items:center}
.stat-value{display:block;font:800 27px 'Plus Jakarta Sans',sans-serif;margin:13px 0 4px;color:#192844}
.stat-change{font-size:10px;color:#8b96a8}
.content-grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(260px,1fr);gap:18px}
.panel{padding:21px;min-width:0}.panel-heading{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px}
.panel-heading h2{font:700 14px 'Plus Jakarta Sans',sans-serif;margin:0 0 5px}.panel-heading p{font-size:10px;color:#929bad;margin:0}
.text-button{display:flex;align-items:center;gap:4px;border:0;background:none;color:#3165dc;font-size:11px;font-weight:700}
.table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;text-align:left;white-space:nowrap}
th{font-size:9px;letter-spacing:.5px;color:#9aa4b5;font-weight:700;padding:0 12px 12px;border-bottom:1px solid #edf0f5}
td{font-size:10px;color:#7b8799;padding:13px 12px;border-bottom:1px solid #f0f2f6}
tbody tr:last-child td{border:0}.candidate-cell{display:flex;align-items:center;gap:9px}.candidate-cell strong{font-size:10px;color:#354258}
.score{color:#273a5c}.status{display:inline-block;border-radius:20px;padding:5px 8px;font-size:9px;font-weight:700}
.status-strong{background:#e8f8ef;color:#24945a}.status-good{background:#edf3ff;color:#3769d9}.status-review{background:#fff4e7;color:#c17a24}
.activity-list{display:grid}.activity-item{display:flex;gap:11px;padding:13px 0;border-bottom:1px solid #f0f2f6}.activity-item:last-child{border:0}
.activity-icon{width:32px;height:32px;flex:none;border-radius:9px;display:grid;place-items:center}
.purple{background:#f0edff;color:#7962d6}.green{background:#e8f8ef;color:#29965f}.orange{background:#fff3e6;color:#c78332}
.activity-item strong{font-size:10px;color:#354258}.activity-item p{font-size:9px;color:#8792a4;margin:4px 0 7px}.activity-item small{font-size:9px;color:#a0a9b7;display:flex;align-items:center;gap:4px}
.demo-note{margin-top:18px;padding:12px 14px;background:#edf3ff;border:1px solid #e0e9ff;color:#5572ad;border-radius:8px;font-size:10px;display:flex;align-items:center;gap:8px}
.placeholder-page{min-height:55vh;display:flex;flex-direction:column;align-items:flex-start;justify-content:center}
.placeholder-page h1{margin-bottom:10px}.placeholder-page .primary-button{margin-top:22px}
.placeholder-icon{width:48px;height:48px;display:grid;place-items:center;background:#eaf0ff;color:#3264df;border-radius:13px;margin-bottom:22px}
.mobile-menu,.mobile-close,.mobile-overlay{display:none}
@media(max-width:1050px){.content-grid{grid-template-columns:1fr}.stats-grid{grid-template-columns:repeat(2,1fr)}}
@media(max-width:700px){.sidebar{transform:translateX(-100%);transition:transform .2s ease}.sidebar-open{transform:translateX(0)}.mobile-overlay{display:block;position:fixed;inset:0;background:#14213b66;border:0;z-index:4}.mobile-menu,.mobile-close{display:grid}.brand{justify-content:space-between}.main-area{margin-left:0}.topbar{height:60px;padding:0 17px}.page-content{padding:25px 17px}.welcome-row{align-items:flex-start;flex-direction:column}.welcome-row h1{font-size:23px}.stats-grid{gap:10px}.stat-card{padding:14px}.stat-value{font-size:23px}.panel{padding:15px}.search-button{display:none}}
@media(max-width:380px){.stats-grid{grid-template-columns:1fr}.topbar-actions{gap:10px}}
EOF

write_file "src/index.css" <<'EOF'
* { box-sizing: border-box; }
html { min-width: 320px; }
body { margin: 0; }
button, input, textarea, select { font: inherit; }
EOF

write_file "src/lib/api.js" <<'EOF'
import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  headers: { "Content-Type": "application/json" },
});

export default api;
EOF

write_file "src/utils/formatters.js" <<'EOF'
export function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function formatScore(value) {
  const score = Number(value);
  return Number.isFinite(score) ? `${score}%` : "—";
}
EOF

write_file "src/types/index.js" <<'EOF'
// Shared frontend data shapes can be documented here as the project grows.
// Suggested entities: User, Company, Job, Assessment, Invitation,
// Submission, Evaluation.
EOF

# -------------------------------------------------------------------
# BACKEND: Express API + Supabase client.
# -------------------------------------------------------------------

write_file "backend/package.json" <<'EOF'
{
  "name": "skillproof-ai-api",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "nodemon src/server.js",
    "start": "node src/server.js"
  },
  "dependencies": {
    "@supabase/supabase-js": "^2.57.0",
    "cors": "^2.8.5",
    "dotenv": "^16.4.7",
    "express": "^4.21.2",
    "helmet": "^8.0.0"
  },
  "devDependencies": {
    "nodemon": "^3.1.9"
  }
}
EOF

write_file "backend/src/config/supabase.js" <<'EOF'
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.warn("Supabase environment variables are missing. Database routes will not work.");
}

export const supabase = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;
EOF

write_file "backend/src/middleware/errorHandler.js" <<'EOF'
export function notFound(req, res) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(error, req, res, next) {
  console.error(error);
  res.status(error.status || 500).json({
    success: false,
    message: error.message || "Internal server error",
  });
}
EOF

write_file "backend/src/controllers/health.controller.js" <<'EOF'
export function getHealth(req, res) {
  res.status(200).json({
    success: true,
    message: "SkillProof AI API is running.",
    timestamp: new Date().toISOString(),
  });
}
EOF

write_file "backend/src/controllers/jobs.controller.js" <<'EOF'
import { supabase } from "../config/supabase.js";

export async function getJobs(req, res, next) {
  try {
    if (!supabase) {
      return res.status(503).json({ success: false, message: "Database is not configured." });
    }

    const { data, error } = await supabase
      .from("jobs")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function createJob(req, res, next) {
  try {
    if (!supabase) {
      return res.status(503).json({ success: false, message: "Database is not configured." });
    }

    const { title, description, required_skills, employment_type } = req.body;

    if (!title?.trim()) {
      return res.status(400).json({ success: false, message: "Job title is required." });
    }

    const { data, error } = await supabase
      .from("jobs")
      .insert([{
        title: title.trim(),
        description: description || "",
        required_skills: Array.isArray(required_skills) ? required_skills : [],
        employment_type: employment_type || "Full-time",
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}
EOF

write_file "backend/src/routes/health.routes.js" <<'EOF'
import { Router } from "express";
import { getHealth } from "../controllers/health.controller.js";

const router = Router();
router.get("/", getHealth);

export default router;
EOF

write_file "backend/src/routes/jobs.routes.js" <<'EOF'
import { Router } from "express";
import { createJob, getJobs } from "../controllers/jobs.controller.js";

const router = Router();
router.get("/", getJobs);
router.post("/", createJob);

export default router;
EOF

write_file "backend/src/routes/index.js" <<'EOF'
import { Router } from "express";
import healthRoutes from "./health.routes.js";
import jobsRoutes from "./jobs.routes.js";

const router = Router();

router.use("/health", healthRoutes);
router.use("/jobs", jobsRoutes);

// Add assessment, invitation, submission, candidate and evaluation routes here.

export default router;
EOF

write_file "backend/src/app.js" <<'EOF'
import express from "express";
import cors from "cors";
import helmet from "helmet";
import apiRoutes from "./routes/index.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";

const app = express();

app.use(helmet());
app.use(cors({
  origin: process.env.CLIENT_URL || "http://localhost:5173",
}));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
  res.json({ name: "SkillProof AI API", status: "running" });
});

app.use("/api", apiRoutes);
app.use(notFound);
app.use(errorHandler);

export default app;
EOF

write_file "backend/src/server.js" <<'EOF'
import "dotenv/config";
import app from "./app.js";

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`SkillProof AI API running at http://localhost:${PORT}`);
});
EOF

write_file "backend/.env.example" <<'EOF'
PORT=5000
CLIENT_URL=http://localhost:5173

# Get these from your Supabase project dashboard.
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
EOF

# -------------------------------------------------------------------
# DATABASE: initial relational schema for the MVP.
# -------------------------------------------------------------------

write_file "backend/database/schema.sql" <<'EOF'
-- SkillProof AI initial PostgreSQL schema.
-- Run this in the Supabase SQL Editor after creating a project.
-- This is a starting schema; add and test Row Level Security policies
-- before exposing real candidate or company data.

create extension if not exists pgcrypto;

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  company_id uuid references companies(id) on delete set null,
  full_name text not null,
  role text not null check (role in ('recruiter', 'candidate', 'hiring_manager')),
  created_at timestamptz not null default now()
);

create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id) on delete cascade,
  created_by uuid references profiles(id) on delete set null,
  title text not null,
  description text not null default '',
  required_skills text[] not null default '{}',
  employment_type text not null default 'Full-time',
  status text not null default 'draft'
    check (status in ('draft', 'published', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists assessments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  title text not null,
  instructions text not null default '',
  status text not null default 'draft'
    check (status in ('draft', 'published', 'archived')),
  duration_minutes integer,
  created_at timestamptz not null default now()
);

create table if not exists assessment_tasks (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments(id) on delete cascade,
  title text not null,
  description text not null default '',
  task_type text not null default 'practical',
  max_score numeric(6,2) not null default 100,
  position integer not null default 0
);

create table if not exists invitations (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments(id) on delete cascade,
  candidate_email text not null,
  candidate_id uuid references profiles(id) on delete set null,
  token_hash text unique,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'completed', 'expired')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists submissions (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references invitations(id) on delete cascade,
  candidate_id uuid references profiles(id) on delete set null,
  answers jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now(),
  status text not null default 'submitted'
    check (status in ('submitted', 'processing', 'evaluated', 'failed'))
);

create table if not exists evaluations (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null unique references submissions(id) on delete cascade,
  overall_score numeric(5,2),
  strengths jsonb not null default '[]'::jsonb,
  improvement_areas jsonb not null default '[]'::jsonb,
  feedback text not null default '',
  evaluation_method text not null default 'assisted',
  reviewed_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_jobs_company_id on jobs(company_id);
create index if not exists idx_assessments_job_id on assessments(job_id);
create index if not exists idx_invitations_assessment_id on invitations(assessment_id);
create index if not exists idx_submissions_candidate_id on submissions(candidate_id);
EOF

write_file ".env.example" <<'EOF'
# Vite frontend environment variables.
VITE_API_URL=http://localhost:5000/api
EOF

write_file "README-SKILLPROOF.md" <<'EOF'
# SkillProof AI

AI-assisted practical candidate assessment platform, initially focused on junior and entry-level software developer hiring.

## Current project structure

- `src/` — Vite + React frontend
- `backend/` — Express API
- `backend/database/schema.sql` — initial Supabase/PostgreSQL schema

## Run the frontend

From the project root:

```bash
npm install
npm run dev
```

## Run the backend

Open a second terminal:

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

On Windows PowerShell, copy the environment file with:

```powershell
Copy-Item .env.example .env
```

Add your Supabase project URL and service-role key to `backend/.env`.
Never put the service-role key in a `VITE_` variable or commit it to Git.

## Database setup

1. Create a Supabase project.
2. Open its SQL Editor.
3. Run `backend/database/schema.sql`.
4. Configure the backend environment variables.

## API check

When the backend is running, open:

`http://localhost:5000/api/health`

## Important security note

This is a development scaffold. Before using real candidate data or deploying publicly,
implement authentication, role-based authorization, company-level data isolation,
Row Level Security policies, invitation-token security, input validation and rate limiting.
AI-generated evaluations must remain decision-support information; recruiters make final hiring decisions.
EOF

echo ""
echo "Installing frontend dependencies..."
npm install react-router-dom lucide-react axios

echo ""
echo "Installing backend dependencies..."
(
  cd backend
  npm install
)

echo ""
echo "----------------------------------------------------"
echo "SkillProof AI scaffold created successfully."
echo "----------------------------------------------------"
echo "Frontend: npm run dev"
echo "Backend:  cd backend && npm run dev"
echo "Database: backend/database/schema.sql"
echo ""
echo "Next: configure backend/.env with your Supabase credentials."
echo "Review the generated files and backup files before committing."
