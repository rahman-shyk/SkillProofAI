# SkillProof AI: project instructions for Copilot

SkillProof AI is a hiring platform. Companies create jobs, generate practical assessments with AI, invite candidates, and review AI-assisted evaluation reports. **AI output is decision support only; a human makes every hiring decision.** Say so in the UI wherever an AI score or summary is shown.

## Stack

- Frontend: React 19 + Vite, `react-router-dom` 7, `@supabase/supabase-js` v2, `lucide-react`, `recharts`. Plain CSS (`src/app/app.css`, `src/app/theme.css`). JavaScript/JSX only in `src/`.
- Backend: Supabase (Postgres + Auth + Storage + Edge Functions). Edge Functions are TypeScript on Deno in `supabase/functions/<name>/index.ts`, shared code in `supabase/functions/_shared/`.
- There is no Express server. The browser talks to Supabase directly and RLS enforces security.

## Source of truth for the database

Read `supabase/DATABASE.md` and `supabase/migrations/*.sql` before writing any query. **Never invent tables, columns, enum values or RPC names.** If something is missing, add a new migration with the next free number instead of changing an old one. Migrations 001–007 already exist.

Rules baked into the schema that you must respect:

- Multi-tenant: every org-scoped row has `organization_id`. RLS already restricts reads/writes; still filter by `org.id` from `useAuth()` for correct, fast queries.
- Roles (`organization_members.role`): `owner`, `admin`, `recruiter`, `hiring_manager`, `technical_reviewer`. Writers on jobs/candidates/assessments/invitations: owner, admin, recruiter. Reviewers (may update evaluations, write feedback): those plus hiring_manager, technical_reviewer. Hide buttons the user's role cannot use.
- Candidates (`profiles.account_type = 'candidate'`) can NEVER read `evaluations`, `task_checks` (answer keys), `task_rubric_criteria`, notes or other candidates. They read their own invitations/submissions, assessments they were invited to, and released feedback via `rpc('my_released_feedback')`.
- `submissions`, `evaluations` and children, `notifications` (insert), `audit_logs` and `application_stage_history` are written by triggers, RPCs or Edge Functions (service role). Do not insert into them from the browser.
- `evaluations` can only be updated from the browser on these columns: `review_status`, `override_percentage`, `override_reason`, `summary`. `profiles` only: `full_name`, `avatar_url`, `phone`, `timezone`, `last_seen_at`. `notifications` only: `read_at`.
- Assessment content (`assessment_tasks`, `task_checks`, `task_rubric_criteria`) is locked by a trigger once any invitation exists. Show a read-only state and offer "Duplicate".
- Application stage order (enum order matters): `applied, invited, in_progress, submitted, evaluated, shortlisted, interview, offer, hired, rejected, withdrawn`. Triggers move it forward automatically up to `evaluated`; recruiters set the rest manually.
- RPCs available: `create_organization`, `accept_team_invitation`, `claim_invitation`, `start_assessment`, `submit_assessment`, `anonymize_candidate`, `dashboard_kpis`, `my_released_feedback`, `set_application_stage(p_application, p_stage, p_note)` (the ONLY way reviewers change a stage/decision; managers may also update applications directly). Service-role only: `record_evaluation`, `expire_overdue_invitations`.
- Views: `v_application_overview`, `v_pipeline_funnel`, `v_skill_insights`.
- Tokens (invitations, team invites): store only the SHA-256 hex hash in `token_hash`; the raw token exists only in the emailed link. Hash in the browser with `crypto.subtle.digest('SHA-256', ...)` and hex-encode.

## Data-access conventions

- Put queries in `src/features/<feature>/<feature>Api.js` as plain async functions that take the `supabase` client as the first argument (see `src/features/dashboard/dashboardApi.js`). Components never call `supabase` directly.
- Always check `error`. Map common codes: `23505` duplicate → friendly message; `42501`/RLS → "You don't have permission"; `P0001` (a `raise exception` from our triggers) → show `error.message` as-is, it is written for humans.
- Use `.maybeSingle()` when zero rows is valid. Use `{ count: 'exact', head: true }` for counts. Paginate lists with `.range()` (page size 20).
- PostgREST embedding is ambiguous when two foreign keys point to the same table. `organization_members → profiles` has two (`profile_id`, `invited_by`): use `profiles!organization_members_profile_id_fkey(...)`. Do not embed through `invitations → applications`; run a second query instead.
- The browser only ever uses the publishable key (`VITE_SUPABASE_PUBLISHABLE_KEY`). The service-role key and every AI/email key live only in Edge Function secrets.

## UI conventions

- Reuse the existing design. Do not add a UI library. Classes available in `src/app/theme.css`: `.d-head` (page header: `<small>` eyebrow + `<h1>`), `.d-card`, `.d-grid`, `.chip`, `.chip.dark`, `.primary-button`, `.secondary-button`, `.text-button`, `.status.status-<completed|evaluated|shortlisted|pending|in-review|active|draft|paused|rejected>`, `.d-tabs`, `.d-score`, `.d-skill`/`.d-track`, `.d-ai`, `.d-empty`, `.d-banner`, `.auth-note`, `.avatar`, tables inside `.table-wrap`. Colors via CSS variables: `--ink --mute --line --lilac --lilac-ink --lime --lime-ink --amber --canvas`. Headings use `var(--display)`.
- **Use the shared components in `src/components/ui/`** (`PageHeader`, `StatusTabs`, `SearchInput`, `EmptyState`, `RowMenu`, `Notice`) and the `ui-*` classes in `src/app/ui.css` for every list page: toolbar with `SearchInput` + count, `StatusTabs` for status filters (every tab labelled), table inside `.ui-card > .ui-table-wrap > .ui-table`, row actions in a `RowMenu` (never a row of buttons), centered `EmptyState`. No horizontal scrolling at 1280 px: merge columns (two-line cells) instead. Use the lime `Notice` only where AI output is displayed.
- Every list/page needs four states: loading (add class `is-loading`), empty (`.d-empty` with a helpful next step), error (`.d-banner.error`), data.
- Forms: native inputs styled like `.auth-card input`, validate before submit, disable the button while saving, show field errors inline, toast on success (`toast` is passed as a prop from `Shell`).
- Accessible by default: labels on inputs, `aria-label` on icon buttons, keyboard-closable modals, visible focus.
- Responsive down to 380px wide.

## Code conventions

- Function components + hooks. Hooks and contexts go in their own `.js` files, components in `.jsx` (the lint rule `react-refresh/only-export-components` is on).
- Pages are lazy-routable from `src/app/App.jsx` (`Shell` routes). Candidate-portal and public routes live outside `Shell`.
- No `localStorage` for anything security-related. No secrets in the repo.
- Before you finish any task: `npm run lint` and `npm run build` must pass, and you must list the manual checks you ran.
