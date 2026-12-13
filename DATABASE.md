# Copilot prompts: one per feature

## How to use

1. Make sure `.github/copilot-instructions.md` is in the repo root. Copilot reads it automatically, so every prompt below assumes it.
2. Run the SQL migrations in Supabase (SQL Editor, in order). Migrations `001`–`008` already exist; `008` finalizes `ai_runs` with the service role. Feature 06 adds `009` (submission-file storage), Feature 10 adds `010` (feedback notifications), and analytics adds `011` (reporting views).
3. Open Copilot Chat in **Agent mode**. For each feature: open its file, paste the **whole file** as your message, then review the diff before accepting.
4. After each feature run `npm run lint && npm run build`, walk through its **Acceptance checks**, and commit. One feature per branch/commit keeps mistakes easy to undo.
5. Do the features in the order below. Later ones depend on earlier ones.

## Order and dependencies

| #   | File                                         | Proposal feature                                    | Needs                  |
| --- | -------------------------------------------- | --------------------------------------------------- | ---------------------- |
| 00  | `00-ui-polish-shared-components.md`          | Shared UI components (run once after 05, before 06) | 05                     |
| 01  | `01-auth-and-onboarding.md`                  | 1. Registration & login                             | (already partly built) |
| 02  | `02-job-creation.md`                         | 2. Job creation                                     | 01                     |
| 03  | `03-ai-assessment-generator.md`              | 3. AI assessment generator                          | 02                     |
| 04  | `04-assessment-management.md`                | 4. Assessment management                            | 03                     |
| 05  | `05-candidates-and-invitations.md`           | 5. Candidate invitations                            | 04                     |
| 06  | `06-candidate-assessment-portal.md`          | 6. Online assessment                                | 05                     |
| 07  | `07-automated-evaluation.md`                 | 7. Automated evaluation                             | 06                     |
| 08  | `08-evaluation-center-and-reports.md`        | 8. Performance reports                              | 07                     |
| 09  | `09-candidate-comparison.md`                 | 9. Candidate comparison                             | 08                     |
| 10  | `10-candidate-feedback.md`                   | 10. Candidate feedback                              | 08, 06                 |
| 11  | `11-team-activity-notifications-settings.md` | Supporting                                          | 01                     |
| 12  | `12-analytics-and-skill-insights.md`         | Supporting                                          | 08                     |
| 13  | `13-deployment-and-end-to-end-testing.md`    | Deployment and the proposal's 3 tests               | all                    |

Your **MVP** (proposal section 8) is features 02–08. If time is short, stop after 08 and do 10 next.

## Shared Edge Function setup (do once, before 03)

```
npm i -g supabase            # or use npx supabase
supabase login
supabase link --project-ref <your-project-ref>
supabase secrets set AI_PROVIDER=gemini AI_API_KEY=<key from Google AI Studio> AI_MODEL=gemini-4-hydrogen APP_URL=http://localhost:5173 RESEND_API_KEY=<resend key> EMAIL_FROM="SkillProof <onboarding@resend.dev>"
```

Notes:

- Quote any value that has spaces. `AI_MODEL` is the model **ID** (`gemini-4-hydrogen`), not the display name.
- Create the Gemini key in Google AI Studio → API keys.
- `EMAIL_FROM` must look like `Name <address>`. Resend only sends from a domain you verified (not gmail.com). `onboarding@resend.dev` works for testing, delivering only to the email on your Resend account.
- For local testing put the same values in `supabase/functions/.env` (add it to `.gitignore`) and run `supabase functions serve --env-file supabase/functions/.env`.
  Deploy a function with `supabase functions deploy <name>`.
  Supabase Dashboard → Authentication → URL Configuration: set Site URL to your app URL and add redirect URLs `/reset-password`, `/invite/*`, `/join/*`.

## Routes map (final app)

Public: `/login` `/forgot-password` `/reset-password` `/invite/:token` `/join/:token` `/legal/terms` `/legal/privacy`
Company (inside `Shell`): `/` `/jobs` `/jobs/new` `/jobs/:jobId` `/assessments` `/assessments/:assessmentId` `/candidates` `/candidates/:candidateId` `/invitations` `/evaluations` `/reports` `/reports/:applicationId` `/comparison` `/analytics` `/skill-insights` `/team` `/activity` `/settings`
Candidate portal (own layout): `/candidate` `/candidate/assessments/:invitationId` `/candidate/take/:submissionId` `/candidate/submitted/:submissionId` `/candidate/results`

## Tips for better results

- If Copilot invents a column, say: "Read supabase/migrations again; that column doesn't exist."
- If a change is large, ask for a plan first: "List the files you'll create and wait for my OK."
- Keep Edge Function prompts separate from UI prompts: deploy and test the function with `curl` before building its UI.
