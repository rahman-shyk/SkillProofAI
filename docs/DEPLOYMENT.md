# Deployment checklist

Frontend hosting is Vercel. Authentication, database, storage, realtime, scheduled jobs, and Edge Functions belong in Supabase.

## Vercel frontend

- [x] `vercel.json` rewrites application routes to `/index.html` for SPA deep links.
- [ ] Import the repository in Vercel with the Vite framework preset.
- [ ] Set build command to `npm run build` and output directory to `dist`.
- [ ] Add these two variables for each Vercel environment (Preview and Production as appropriate):

  | Variable | Value |
  |---|---|
  | `VITE_SUPABASE_URL` | Supabase project URL |
  | `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable/anon key |

- [ ] Confirm no service-role, AI-provider, or Resend secret is configured in Vercel.
- [ ] Deploy and hard-refresh `/`, `/login`, `/reports`, `/candidate`, `/invite/test-token`, and `/join/test-token`. Expected: the Vite application loads rather than a host 404; protected/invalid links may then show the app’s normal auth or validation state.

## Supabase production project

The items below are operational checks and remain **unchecked until completed against the production project**. No production project credentials or URL are available in this checkout.

### Database and RLS

- [ ] Restore and review the canonical migration set `001`–`011`, then apply them in order to the production project (for example: `supabase link --project-ref YOUR_PRODUCTION_PROJECT_REF`, verify the linked project, then `supabase db push`; or use the approved SQL workflow).
- [ ] Confirm the required tables, RPCs, policies, Storage policies, and realtime publication changes exist after migration.
- [ ] Run this query in the production SQL Editor; it must return no rows:

  ```sql
  select tablename
  from pg_tables
  where schemaname = 'public'
    and not rowsecurity;
  ```

- [ ] Confirm the service-role key value exists only in Supabase Function secrets and is absent from application code, Vercel variables, build output, and repository history. Run `git grep -i service_role` and inspect every result; variable names and dummy placeholders are not credentials.

**Current blocker:** this repository snapshot has no `supabase/migrations` files. Its `supabase/database.sql` is a different starter schema and is not a substitute for the documented organization-based migration set. Do not apply a partial or mismatched schema to production.

### Authentication

- [ ] Auth → Providers: enable Email.
- [ ] Decide whether to require email confirmation (recommended: enabled); record the decision for the test project.
- [ ] Auth → URL Configuration: set the production Site URL.
- [ ] Add full production redirect URLs for `https://<production-host>/reset-password`, `https://<production-host>/invite/*`, and `https://<production-host>/join/*`.
- [ ] Verify confirmation and recovery emails return to the production host.

### Edge Functions and secrets

- [ ] Configure these values as Supabase Function secrets only:

  | Secret | Purpose |
  |---|---|
  | `AI_PROVIDER` | Selected AI provider |
  | `AI_API_KEY` | Provider credential |
  | `AI_MODEL` | Selected model |
  | `APP_URL` | Public production application URL |
  | `RESEND_API_KEY` | Email provider credential |
  | `EMAIL_FROM` | Verified sender address |

- [ ] Deploy `generate-assessment`.
- [ ] Deploy `send-invitation`.
- [ ] Deploy `evaluate-submission`.
- [ ] Deploy `evaluate-pending`.
- [ ] Deploy `draft-feedback`.
- [ ] Deploy `send-team-invitation`.
- [ ] Verify logs and a non-production test email/AI request without exposing secret values.

**Current blocker:** this checkout contains no `supabase/functions` sources. Restore and review the trusted function implementations before deploying; the names above are the expected deployment set, not evidence that they exist here.

The current `git grep -i service_role` scan finds the legacy `setup-skillproof.sh` generator’s environment-variable name and dummy placeholder. It does not contain a real credential; do not treat that obsolete generated backend as the production architecture. After this checklist is committed, its own literal scan command will also be a match.

### Scheduled jobs

- [ ] Schedule `expire_overdue_invitations()` every 15 minutes.
- [ ] Schedule the `evaluate-pending` Edge Function every 10 minutes.
- [ ] Confirm both schedules succeed and do not expose service-role credentials in SQL files or source control. Use Supabase Cron/`pg_cron` and the approved secret-backed invocation pattern for the project.

### Storage

- [ ] Create/verify the private `submission-files` bucket with a 25 MB file limit.
- [ ] Apply and inspect the Storage policies from migration `008`.
- [ ] Verify a candidate can access only their own submission files and authorized organization members can read the appropriate files.

**Current blocker:** migration `008` is not present in this checkout, so its policies cannot be applied or verified from these sources.

## Production smoke, performance, and security

- [ ] Verify the production URL works on a hard refresh of a nested route.
- [ ] Complete all three scenarios in [docs/TEST-PLAN.md](TEST-PLAN.md) using production-safe test accounts and records.
- [ ] Run Lighthouse in mobile mode on `/login`; record the report and confirm Performance is greater than 80.
- [ ] Review the browser bundle and Vercel configuration to confirm only the two public Supabase variables are present.
- [ ] Capture the migration revision, function deployment versions, cron status, RLS query output, Lighthouse report, and test results for the release record.

## Repository checks

- [x] `npm run lint`
- [x] `npm run build`
- [ ] Live Supabase, Vercel, Lighthouse, and end-to-end acceptance checks (not run: deployment credentials and canonical migrations are unavailable here).
