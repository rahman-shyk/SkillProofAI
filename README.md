# SkillProof AI

SkillProof AI is a hiring platform for creating practical assessments, inviting candidates, and reviewing AI-assisted evaluation reports. Recruiters use the reports as decision support; **a human makes every hiring decision**.

## Architecture

```mermaid
flowchart LR
  Browser["Recruiter / candidate browser<br/>React 19 + Vite"] -->|HTTPS + user JWT| Auth["Supabase Auth"]
  Browser -->|PostgREST requests<br/>RLS enforced| DB["Supabase Postgres"]
  Browser -->|Private object access| Storage["Supabase Storage"]
  DB --> Functions["Supabase Edge Functions"]
  Functions -->|AI requests| AI["Configured AI provider"]
  Functions -->|Invitation email| Email["Resend"]
  Vercel["Vercel static hosting"] --> Browser
```

The browser uses only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Database access is governed by Supabase Row Level Security. Service-role, AI-provider, and email credentials must remain in Supabase Function secrets and must never be exposed to Vite.

## Local setup

Requirements: Node.js compatible with the Vite version in `package.json`, npm, and (for Supabase work) the Supabase CLI.

```sh
npm i
```

Copy `.env.example` to `.env.local` and set the two browser-safe values:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

Run the frontend:

```sh
npm run dev
```

To connect a local checkout to Supabase, link the project and apply the canonical migrations before starting the local Supabase stack:

```sh
supabase init
supabase start
supabase db reset
supabase functions serve
```

If `supabase/config.toml` already exists, skip `supabase init`. `supabase db reset` applies migrations to the local development database. Use `supabase link` and `supabase db push` only for an explicitly reviewed remote deployment. **Checkout status:** `supabase/migrations/001–011` and the product Edge Functions are not present in this repository snapshot. Restore the canonical migration/function sources before running local migrations or relying on live product flows. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

Run validation:

```sh
npm run lint
npm run build
```

## Roles

| Role | Main capabilities |
|---|---|
| Owner | Full organization access and team ownership |
| Admin | Team and organization administration; hiring workflows |
| Recruiter | Create and manage jobs, candidates, assessments, and invitations |
| Hiring manager | Review evaluations, provide feedback, and make hiring decisions |
| Technical reviewer | Review candidate evaluations and provide technical feedback |
| Candidate | Complete invited assessments and view feedback released to them |

Candidates must not be able to read answer keys, rubrics, unreleased evaluations, or other candidates’ records. RLS policies are the security boundary, not UI visibility.

## Demo accounts and screenshots

Create company test accounts through the app’s sign-up flow; do not commit real credentials. The candidate registration/assessment portal is not present in this checkout, so its demo account and end-to-end candidate flow require that feature to be restored. Signed-out pages may show mock/demo data.

<!-- Screenshot placeholder: add approved product screenshots under docs/screenshots/ -->

## AI and hiring ethics

AI-generated scores, summaries, and feedback are advisory decision support only. They must not make or imply an automated hiring decision; an authorized human reviews the evidence and makes every hiring decision.
