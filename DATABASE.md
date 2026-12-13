# SkillProof AI — Database design

PostgreSQL 15+ on Supabase. 32 tables, 8 migrations in `supabase/migrations/`, run in order:

| File | Contents |
|---|---|
| `001_schema.sql` | enums, tables, constraints, indexes |
| `002_logic.sql` | triggers, RPC functions, reporting views |
| `003_rls.sql` | Row Level Security policies and grants |
| `004_seed_skills.sql` | 35 global skills for junior developer hiring |
| `006_evaluation_and_feedback_rpcs.sql` | `record_evaluation()` (atomic evaluation write, service role only), `my_released_feedback()`, `expire_overdue_invitations()` |
| `007_application_decisions.sql` | `set_application_stage()` so reviewers can record decisions without write access to the whole application |
| `005_dashboard_support.sql` | adds `evaluation_id` and `years_experience` to `v_application_overview` for the dashboard |
| `008_ai_runs_service_updates.sql` | allows the Edge Function service role to finalize its AI run audit row |

**Run:** Supabase CLI (`supabase db push`) or paste each file into the SQL Editor in order.
This replaces the starter `schema.sql` from `setup-skillproof.sh`; use a fresh project or drop the old tables first.

## ER diagram (core)

```mermaid
erDiagram
  organizations ||--o{ organization_members : has
  profiles ||--o{ organization_members : "joins as role"
  organizations ||--o{ jobs : owns
  organizations ||--o{ candidates : "CRM records"
  jobs ||--o{ job_skills : requires
  skills ||--o{ job_skills : "tagged in"
  jobs ||--o{ assessments : has
  assessments ||--o{ assessment_tasks : contains
  assessment_tasks ||--o{ task_checks : "auto tests / answer key"
  assessment_tasks ||--o{ task_rubric_criteria : "AI + human rubric"
  assessment_tasks ||--o{ task_skills : measures
  jobs ||--o{ applications : receives
  candidates ||--o{ applications : submits
  applications ||--o{ application_stage_history : logs
  applications ||--o{ application_notes : has
  applications ||--o{ invitations : "is invited via"
  assessments ||--o{ invitations : "sent as"
  invitations ||--o{ submissions : "attempts"
  submissions ||--o{ submission_answers : contains
  submission_answers ||--o{ submission_files : attaches
  submissions ||--o{ evaluations : "scored by (versioned)"
  evaluations ||--o{ task_evaluations : breaks_into
  task_evaluations ||--o{ criterion_scores : "per rubric criterion"
  evaluations ||--o{ skill_scores : "per skill"
  evaluations ||--o{ evaluation_insights : "strengths / gaps"
  evaluations ||--o| candidate_feedback : "released to candidate"
  jobs ||--o{ comparisons : "side-by-side"
  comparisons ||--o{ comparison_items : includes
  applications ||--o{ comparison_items : compared
```

## Feature → tables

| Proposal feature | Tables / functions |
|---|---|
| 1 Registration & login | `auth.users` → `profiles` (trigger), `organizations`, `organization_members`, `create_organization()`, `team_invitations`, `accept_team_invitation()`, `consent_records` |
| 2 Job creation | `jobs`, `job_skills` (importance + benchmark `target_score`), `skills` |
| 3 AI assessment generator | `ai_runs` (prompt, model, output, tokens) → `assessments.ai_run_id` |
| 4 Assessment management | `assessments`, `assessment_tasks`, `task_checks`, `task_rubric_criteria`, `task_skills` |
| 5 Candidate invitations | `candidates`, `applications`, `invitations`, `claim_invitation()` |
| 6 Online assessment | `start_assessment()`, `submissions`, `submission_answers`, `submission_files`, `submit_assessment()` |
| 7 Automated evaluation | `evaluations`, `task_evaluations`, `criterion_scores`, `ai_runs` |
| 8 Performance reports | `skill_scores`, `evaluation_insights`, views `v_application_overview`, `v_skill_insights` |
| 9 Candidate comparison | `comparisons`, `comparison_items` |
| 10 Candidate feedback | `candidate_feedback` (draft → released) |
| Dashboard / analytics | `dashboard_kpis(org)`, `v_pipeline_funnel`, `application_stage_history` |
| Team, Activity logs, Notifications | `organization_members`, `audit_logs` (auto-filled), `notifications` |

## Design decisions

- **Multi-tenant by `organization_id`**, enforced three ways: RLS policies, composite foreign keys (e.g. an application's job and candidate must belong to the same organization), and `security_invoker` views.
- **`candidates` is a per-company record**, separate from `profiles` (login accounts). A recruiter can add someone who has no account yet; the link (`candidates.profile_id`) is made only after the person verifies the invited email.
- **Pipeline is automatic.** `applications.stage` advances through triggers: invite → `invited`, start → `in_progress`, submit → `submitted`, evaluation saved → `evaluated`. Every change is written to `application_stage_history`. The enum order is the pipeline order; stages never go backwards automatically.
- **Candidates can't see answer keys, rubrics or raw evaluations.** Those live in separate tables with staff-only policies. Candidates only read `candidate_feedback` rows a recruiter has set to `released`.
- **AI is decision support.** `evaluations.advisory_band` is advisory; recruiters approve or override (`review_status`, `override_percentage` + required `override_reason`), and `reviewed_by` is stamped automatically. Every AI call is stored in `ai_runs` for audit and cost tracking.
- **Fairness and reproducibility.** Assessment content is locked once any invitation exists (duplicate to change it). Evaluations are versioned; exactly one is `is_current`.
- **Token security.** Only the SHA-256 hash of invitation tokens is stored. Time limits are enforced server-side (answers rejected after duration + 2 min grace).
- **Privacy.** Minimal PII, `anonymize_candidate()` for erasure requests (scores stay, identity goes), append-only `audit_logs`, consent history.

## Backend usage notes

Use the **anon/user key + the user's JWT** from the browser. Use the **service-role key only on the server** for work RLS deliberately blocks: inserting evaluations/skill scores, moving submissions to `evaluating`, and sending notifications.

Creating an invitation (Node):

```js
import crypto from "node:crypto";
const token = crypto.randomBytes(32).toString("base64url");           // goes in the email link
const token_hash = crypto.createHash("sha256").update(token).digest("hex");
await supabase.from("invitations").insert({ organization_id, application_id, assessment_id,
  candidate_id, email, token_hash, message });
```

Candidate flow from the link `/invite/<token>`: sign up or log in → `rpc("claim_invitation", { p_token })` → `rpc("start_assessment", { p_invitation })` → upsert `submission_answers` while answering → `rpc("submit_assessment", { p_submission })`.

Storage buckets to create: `resumes` and `submission-files`, with paths `{organization_id}/{candidate_id}/...` and policies mirroring the tables above.

## Frontend wiring (React + supabase-js)

| File | Role |
|---|---|
| `src/lib/supabase.js` | client; `null` when env vars are missing, so the app falls back to demo data |
| `src/features/auth/AuthProvider.jsx` | session, profile, first organization, sign in/up/out, `create_organization` |
| `src/features/dashboard/dashboardApi.js` | `fetchDashboard()`: `rpc("dashboard_kpis")` plus `v_pipeline_funnel`, `v_application_overview`, `skill_scores`, `job_skills`, `jobs`, `invitations` |
| `src/features/dashboard/DashboardData.jsx` | one shared fetch for the dashboard and sidebar; refreshes when the tab regains focus |

The dashboard has five modes: `demo` (signed out), `loading`, `candidate` (wrong account type), `no-org` (shows the create-company form) and `live`.
Needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local`.

## Known gaps / next steps

- A scheduled job (pg_cron or an Edge Function) should mark overdue invitations `expired`; the claim/start functions already reject them.
- Storage bucket policies are not included (they depend on your upload design).
- Add rate limiting on the token endpoints at the API layer.