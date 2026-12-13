import { candidates as mockCandidates, jobs as mockJobs } from "../../data/mockData";

// Pipeline order. Index comparisons below rely on it (matches the application_stage enum).
const ORDER = ["applied", "invited", "in_progress", "submitted", "evaluated", "shortlisted", "interview", "offer", "hired"];
export const STAGES = [
  ["Applied", "applied"], ["Invited", "invited"], ["Started", "in_progress"], ["Completed", "submitted"],
  ["Evaluated", "evaluated"], ["Shortlisted", "shortlisted"], ["Hired", "hired"],
];
export const EVALUATED_INDEX = 4;

const STAGE_LABEL = {
  applied: "Applied", invited: "Invited", in_progress: "In progress", submitted: "Submitted", evaluated: "Evaluated",
  shortlisted: "Shortlisted", interview: "Interview", offer: "Offer", hired: "Hired", rejected: "Rejected", withdrawn: "Withdrawn",
};
const STAGE_PILL = {
  applied: "pending", invited: "pending", in_progress: "in-review", submitted: "completed", evaluated: "evaluated",
  shortlisted: "shortlisted", interview: "shortlisted", offer: "shortlisted", hired: "completed", rejected: "rejected", withdrawn: "rejected",
};
const JOB_LABEL = { draft: "Draft", open: "Active", paused: "Paused", closed: "Closed" };
const JOB_PILL = { draft: "draft", open: "active", paused: "paused", closed: "rejected" };

const shortDate = value => (value ? new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—");
const initialsOf = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join("");
const unwrap = ({ data, error }) => { if (error) throw error; return data; };

/** "How many applications reached each stage", computed from today's stage counts. */
function reachedPerStage(funnelRows) {
  const now = Object.fromEntries(ORDER.map(stage => [stage, 0]));
  for (const row of funnelRows) if (row.stage in now) now[row.stage] += row.applications;
  return STAGES.map(([label, stage]) => {
    const from = ORDER.indexOf(stage);
    return [label, ORDER.slice(from).reduce((sum, s) => sum + now[s], 0)];
  });
}

const toCandidateRow = row => ({
  id: row.application_id, applicationId: row.application_id, name: row.full_name, initials: initialsOf(row.full_name), role: row.job_title,
  score: row.score == null ? null : Math.round(Number(row.score)),
  status: STAGE_LABEL[row.stage], pill: STAGE_PILL[row.stage], date: shortDate(row.stage_changed_at),
});

async function loadHero(supabase, row) {
  const [skillRows, benchmarkRows, evaluation] = await Promise.all([
    supabase.from("skill_scores").select("skill_id, score, skills(name)").eq("evaluation_id", row.evaluation_id).then(unwrap),
    supabase.from("job_skills").select("skill_id, target_score").eq("job_id", row.job_id).then(unwrap),
    supabase.from("evaluations").select("summary").eq("id", row.evaluation_id).maybeSingle().then(unwrap),
  ]);
  const benchmark = Object.fromEntries(benchmarkRows.map(b => [b.skill_id, Number(b.target_score)]));
  const skills = skillRows
    .map(s => [s.skills?.name ?? "Skill", Math.round(Number(s.score)), benchmark[s.skill_id] ?? null])
    .sort((a, b) => b[1] - a[1]);
  return {
    hero: {
      applicationId: row.application_id,
      name: row.full_name, initials: initialsOf(row.full_name), email: row.email, role: row.job_title,
      experience: row.years_experience != null ? `${Number(row.years_experience)} yrs` : "Experience n/a",
      date: shortDate(row.evaluated_at), score: Math.round(Number(row.score)),
      status: "Awaiting your review", skills: skills.slice(0, 3).map(s => s[0]),
    },
    skills: skills.slice(0, 5),
    summary: evaluation?.summary ?? null,
  };
}

/** Everything the dashboard shows, for one organization. RLS scopes every query to the signed-in user. */
export async function fetchDashboard(supabase, orgId) {
  const active = ["pending", "opened", "started"];
  const [kpiRows, funnel, queue, recent, jobRows, nextInvite] = await Promise.all([
    supabase.rpc("dashboard_kpis", { p_org: orgId }).then(unwrap),
    supabase.from("v_pipeline_funnel").select("stage, applications").eq("organization_id", orgId).then(unwrap),
    supabase.from("v_application_overview").select("*").eq("organization_id", orgId)
      .eq("review_status", "pending_review").order("score", { ascending: false }).limit(1).then(unwrap),
    supabase.from("v_application_overview").select("*").eq("organization_id", orgId)
      .order("stage_changed_at", { ascending: false }).limit(8).then(unwrap),
    supabase.from("jobs").select("id, title, department, status, applications(count), assessments(title, status)")
      .eq("organization_id", orgId).is("deleted_at", null).order("created_at", { ascending: false }).limit(8).then(unwrap),
    supabase.from("invitations").select("expires_at").eq("organization_id", orgId)
      .in("status", active).order("expires_at").limit(1).then(unwrap),
  ]);

  const kpi = kpiRows[0] ?? {};
  const detail = queue[0] ? await loadHero(supabase, queue[0]) : { hero: null, skills: [], summary: null };

  return {
    kpis: {
      awaiting: kpi.awaiting_review ?? 0,
      avg: kpi.avg_score == null ? null : Number(kpi.avg_score),
      openJobs: kpi.open_jobs ?? 0,
      totalCandidates: kpi.total_candidates ?? 0,
      pending: kpi.pending_invitations ?? 0,
      nextDeadline: nextInvite[0] ? shortDate(nextInvite[0].expires_at) : null,
    },
    stages: reachedPerStage(funnel),
    ...detail,
    candidates: recent.map(toCandidateRow),
    jobs: jobRows.map(j => ({
      id: j.id, title: j.title, department: j.department ?? "—",
      applicants: j.applications?.[0]?.count ?? 0,
      assessment: (j.assessments?.find(a => a.status === "published") ?? j.assessments?.[0])?.title ?? "—",
      status: JOB_LABEL[j.status], pill: JOB_PILL[j.status],
    })),
  };
}

/** Sample data shown to signed-out visitors, in exactly the same shape as live data. */
export function demoDashboard() {
  const top = mockCandidates[0];
  return {
    kpis: { awaiting: 8, avg: 78.5, openJobs: 12, totalCandidates: 248, pending: 3, nextDeadline: "16 Dec" },
    stages: [["Applied", 248], ["Invited", 204], ["Started", 176], ["Completed", 148], ["Evaluated", 142], ["Shortlisted", 64], ["Hired", 9]],
    hero: {
      applicationId: null,
      name: top.name, initials: top.initials, email: top.email, role: top.role, experience: top.experience,
      date: "10 Dec", score: top.score, status: "Awaiting your review", skills: top.skills,
    },
    skills: [["React", 94, 70], ["JavaScript", 90, 72], ["CSS", 78, 65], ["Git", 66, 60], ["Testing", 52, 68]],
    summary: "Strong component design and state handling. Testing sits below the benchmark, worth probing in interview.",
    candidates: mockCandidates.map((c, i) => ({
      id: i, applicationId: null, name: c.name, initials: c.initials, role: c.role, score: c.score, status: c.status,
      pill: c.status.toLowerCase().replace(" ", "-"), date: c.date.replace(/, \d{4}$/, ""),
    })),
    jobs: mockJobs.map((j, i) => ({
      id: i, title: j.title, department: j.department, applicants: j.applicants, assessment: j.assessment,
      status: j.status, pill: j.status.toLowerCase(),
    })),
  };
}