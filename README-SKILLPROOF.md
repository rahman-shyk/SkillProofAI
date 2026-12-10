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
