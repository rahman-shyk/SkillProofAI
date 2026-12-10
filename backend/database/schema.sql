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
