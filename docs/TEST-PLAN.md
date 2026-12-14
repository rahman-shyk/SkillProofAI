# Manual end-to-end and security test plan

Run this plan in a dedicated Supabase test project before production sign-off. Use separate recruiter A, recruiter B, and candidate accounts with inboxes controlled by the test team. Do not use real candidate data.

## Preconditions

- [ ] Apply the canonical migrations and configure Auth, Storage, Realtime, Edge Functions, and cron as listed in [DEPLOYMENT.md](DEPLOYMENT.md).
- [ ] Configure browser environment variables and deploy the frontend to the intended test URL.
- [ ] Decide whether email confirmation is on; if on, have access to the test inboxes.
- [ ] Record build SHA, Supabase project reference, test URL, and tester/date.

## 1. Account creation and login

1. Open `/login` in a private browser session.
2. Register a company account using a controlled email and a unique organization name.
3. If confirmation is enabled, follow the email confirmation link.
4. Sign in, complete workspace setup if prompted, and verify the dashboard loads live data without an error banner.
5. Sign out, sign back in, and verify the same organization and dashboard load.
6. Create/sign in with a separate candidate account. Verify candidate users are sent to `/candidate` and cannot open recruiter-only pages or data.

**Expected:** accounts are distinct, confirmation redirects to the configured site, authenticated requests use the user session, and role access is enforced by RLS as well as the UI.

## 2. Job, assessment, and invitation

1. As recruiter A, create a job and attach at least one required skill and benchmark.
2. Generate an assessment with the configured AI provider; review and edit its content, then publish it.
3. Invite `candidate+test@<controlled-domain>` and verify the invitation is `pending`.
4. Verify the invitation email link opens `/invite/:token` on the test host.
5. Open that link in the candidate browser and complete the sign-in/claim flow.

**Expected:** the invitation belongs to recruiter A’s organization; only the token hash is stored; the candidate can read only the invitation’s released assessment content. The assessment editor becomes read-only after an invitation exists.

## 3. Submission, evaluation, and feedback

1. As the candidate, review instructions and start the assessment.
2. Answer every task; verify autosave status changes and answers survive a page reload.
3. Submit the assessment and verify the candidate sees a submitted confirmation, not scores.
4. As recruiter A, verify the submission appears in “Needs review” and open its report.
5. Review the score, skill/benchmark comparison, task answers, and AI summary. Verify the interface says AI output is decision support only and a human makes the hiring decision.
6. Approve the evaluation, shortlist the application, and release feedback.
7. As the candidate, open the results/feedback page and confirm only released feedback is visible.

**Expected:** submissions and evaluations are created through approved RPC/Edge Function flows; pipeline and notification records update; candidates never see unreleased evaluation data.

## Security checks

- [ ] As a candidate, query `evaluations` and `task_checks` from the browser client. RLS must return no rows or deny access; do not rely on hiding UI controls.
- [ ] As recruiter B in a different organization, query recruiter A’s jobs and candidate records. RLS must return no rows.
- [ ] Call protected RPCs anonymously. Calls must fail without an authenticated, authorized session.
- [ ] Attempt to edit a published assessment after an invitation exists. The database must reject the change.
- [ ] Attempt to update an answer after `started_at + duration + 2 minutes`. The server must reject the write even if the client clock is changed.
- [ ] Verify candidate A cannot read candidate B’s invitations, submissions, answers, or files.
- [ ] Confirm the browser bundle, Vercel configuration, and repository contain no service-role, AI, or email credentials.

## Evidence and result

For each step, record `PASS`, `FAIL`, or `BLOCKED`, the test account role (never its password), timestamp, and a redacted screenshot or request/error reference. File issues for failures and rerun affected cases after fixes.

| Check | Result | Notes |
|---|---|---|
| Account creation / login | BLOCKED | No deployed test URL or canonical migration set in this checkout |
| Job / assessment / invitation | BLOCKED | Recruiter and invitation workflows are currently mock UI in this checkout |
| Submission / evaluation / feedback | BLOCKED | Candidate portal and evaluation/feedback product routes are absent in this checkout |
| Security matrix | BLOCKED | Must be run against the production-equivalent Supabase policies |
| Lighthouse mobile `/login` > 80 | NOT RUN | Requires a deployed or locally served browser test |

Playwright automation is deferred until the live product routes, Supabase fixtures, and test credentials are available; adding tests against the current mock pages would not verify these acceptance criteria.
