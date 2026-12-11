-- =====================================================================
-- SkillProof AI  |  001_schema.sql
-- Types, tables, constraints, indexes.  Target: Supabase (PostgreSQL 15+)
-- Conventions: uuid PKs, timestamptz, snake_case, enums for closed
-- lifecycles, text for open sets, composite FKs to keep tenants isolated.
-- =====================================================================
create extension if not exists pg_trgm with schema extensions;
create schema if not exists private;

-- ---------- ENUMS ----------------------------------------------------
create type public.account_type       as enum ('company_user', 'candidate');
create type public.org_role           as enum ('owner', 'admin', 'recruiter', 'hiring_manager', 'technical_reviewer');
create type public.invite_status      as enum ('pending', 'accepted', 'revoked', 'expired');
create type public.employment_type    as enum ('full_time', 'part_time', 'contract', 'internship');
create type public.experience_level   as enum ('intern', 'entry', 'junior', 'mid', 'senior');
create type public.work_mode          as enum ('onsite', 'hybrid', 'remote');
create type public.job_status         as enum ('draft', 'open', 'paused', 'closed');
create type public.assessment_status  as enum ('draft', 'published', 'archived');
create type public.task_type          as enum ('coding', 'frontend_build', 'multiple_choice', 'short_answer', 'file_upload');
create type public.check_type         as enum ('unit_test', 'output_match', 'lint', 'mcq_answer', 'keyword');
-- ORDER MATTERS: pipeline order; "stage < x" comparisons rely on it.
create type public.application_stage  as enum ('applied', 'invited', 'in_progress', 'submitted', 'evaluated',
                                               'shortlisted', 'interview', 'offer', 'hired', 'rejected', 'withdrawn');
create type public.invitation_status  as enum ('pending', 'opened', 'started', 'completed', 'expired', 'revoked');
create type public.submission_status  as enum ('in_progress', 'submitted', 'evaluating', 'evaluated', 'evaluation_failed');
create type public.evaluation_method  as enum ('automated', 'ai', 'human', 'hybrid');
create type public.review_status      as enum ('pending_review', 'approved', 'overridden');
create type public.insight_kind       as enum ('strength', 'improvement', 'risk');
create type public.feedback_status    as enum ('draft', 'released');
create type public.ai_purpose         as enum ('assessment_generation', 'submission_evaluation', 'feedback_summary');
create type public.ai_run_status      as enum ('queued', 'running', 'succeeded', 'failed');

-- ---------- 1. IDENTITY & TENANCY -----------------------------------
create table public.organizations (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 2 and 120),
  slug          text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  logo_url      text,
  website       text,
  industry      text,
  company_size  text check (company_size in ('1-10','11-50','51-200','201-1000','1000+')),
  timezone      text not null default 'UTC',
  settings      jsonb not null default '{}'::jsonb,   -- invite expiry days, default duration, branding
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

-- One row per auth user (created by trigger in 002). Holds no secrets.
create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  account_type  public.account_type not null,
  full_name     text not null check (char_length(btrim(full_name)) >= 1),
  email         text not null check (email = lower(email)),
  avatar_url    text,
  phone         text,
  timezone      text not null default 'UTC',
  last_seen_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (email);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id      uuid not null references public.profiles(id) on delete cascade,
  role            public.org_role not null,
  invited_by      uuid references public.profiles(id) on delete set null,
  joined_at       timestamptz not null default now(),
  primary key (organization_id, profile_id)
);
create index organization_members_profile_idx on public.organization_members (profile_id);

create table public.team_invitations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email           text not null check (email = lower(email)),
  role            public.org_role not null check (role <> 'owner'),
  token_hash      text not null unique,            -- sha256 hex of the emailed token; raw token is never stored
  status          public.invite_status not null default 'pending',
  invited_by      uuid not null references public.profiles(id) on delete cascade,
  expires_at      timestamptz not null default now() + interval '7 days',
  accepted_by     uuid references public.profiles(id) on delete set null,
  accepted_at     timestamptz,
  created_at      timestamptz not null default now()
);
create unique index team_invitations_pending_key on public.team_invitations (organization_id, email) where status = 'pending';

-- ---------- 2. SKILLS TAXONOMY ---------------------------------------
create table public.skills (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,  -- NULL = global catalogue
  name            text not null check (char_length(btrim(name)) between 1 and 80),
  slug            text not null check (slug ~ '^[a-z0-9][a-z0-9.+#-]*$'),
  category        text not null default 'other'
                  check (category in ('language','frontend','backend','database','tooling','testing','practice','other')),
  description     text,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);
create unique index skills_global_slug_key on public.skills (slug) where organization_id is null;
create unique index skills_org_slug_key    on public.skills (organization_id, slug) where organization_id is not null;

-- ---------- 3. CANDIDATES (org-scoped CRM record) -------------------
create table public.candidates (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  profile_id       uuid references public.profiles(id) on delete set null,   -- linked after the candidate verifies their email
  email            text not null check (email = lower(email)),
  full_name        text not null check (char_length(btrim(full_name)) >= 1),
  phone            text,
  location         text,
  headline         text,
  years_experience numeric(3,1) check (years_experience >= 0 and years_experience <= 60),
  github_url       text,
  portfolio_url    text,
  resume_path      text,                                  -- Supabase Storage path
  source           text not null default 'manual' check (source in ('manual','invitation','career_page','referral','import')),
  created_by       uuid references public.profiles(id) on delete set null,
  anonymized_at    timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id)
);
create unique index candidates_org_email_key on public.candidates (organization_id, email);
create index candidates_profile_idx on public.candidates (profile_id) where profile_id is not null;
create index candidates_name_trgm   on public.candidates using gin (full_name extensions.gin_trgm_ops);

-- ---------- 4. JOBS --------------------------------------------------
create table public.jobs (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  created_by       uuid references public.profiles(id) on delete set null,
  title            text not null check (char_length(btrim(title)) between 2 and 160),
  department       text,
  employment_type  public.employment_type not null default 'full_time',
  experience_level public.experience_level not null default 'junior',
  work_mode        public.work_mode not null default 'onsite',
  location         text,
  description      text not null default '',
  openings         smallint not null default 1 check (openings > 0),
  status           public.job_status not null default 'draft',
  published_at     timestamptz,
  closes_at        timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  unique (id, organization_id)
);
create index jobs_org_status_idx on public.jobs (organization_id, status) where deleted_at is null;
create index jobs_title_trgm     on public.jobs using gin (title extensions.gin_trgm_ops);

create table public.job_skills (
  job_id       uuid not null references public.jobs(id) on delete cascade,
  skill_id     uuid not null references public.skills(id) on delete restrict,
  importance   smallint not null default 3 check (importance between 1 and 5),
  target_score numeric(5,2) not null default 70 check (target_score between 0 and 100),  -- benchmark shown in skill breakdown
  is_required  boolean not null default true,
  primary key (job_id, skill_id)
);
create index job_skills_skill_idx on public.job_skills (skill_id);

-- ---------- 5. AI AUDIT TRAIL ---------------------------------------
create table public.ai_runs (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  requested_by    uuid references public.profiles(id) on delete set null,
  purpose         public.ai_purpose not null,
  status          public.ai_run_status not null default 'queued',
  model           text,
  prompt_version  text,
  subject_type    text,                      -- 'job' | 'assessment' | 'submission'
  subject_id      uuid,
  input           jsonb not null default '{}'::jsonb,
  output          jsonb,
  error           text,
  tokens_in       integer,
  tokens_out      integer,
  latency_ms      integer,
  created_at      timestamptz not null default now(),
  completed_at    timestamptz
);
create index ai_runs_org_created_idx on public.ai_runs (organization_id, created_at desc);
create index ai_runs_subject_idx     on public.ai_runs (subject_type, subject_id);

-- ---------- 6. ASSESSMENTS ------------------------------------------
create table public.assessments (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations(id) on delete cascade,
  job_id             uuid not null,
  title              text not null check (char_length(btrim(title)) between 2 and 160),
  description        text not null default '',
  instructions       text not null default '',
  status             public.assessment_status not null default 'draft',
  duration_minutes   smallint not null default 60 check (duration_minutes between 5 and 480),
  passing_percentage numeric(5,2) not null default 60 check (passing_percentage between 0 and 100),
  max_attempts       smallint not null default 1 check (max_attempts between 1 and 5),
  generated_by_ai    boolean not null default false,
  ai_run_id          uuid references public.ai_runs(id) on delete set null,
  created_by         uuid references public.profiles(id) on delete set null,
  published_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  unique (id, organization_id),
  foreign key (job_id, organization_id) references public.jobs (id, organization_id) on delete cascade
);
create index assessments_job_idx on public.assessments (job_id);
create index assessments_org_status_idx on public.assessments (organization_id, status) where deleted_at is null;

create table public.assessment_tasks (
  id               uuid primary key default gen_random_uuid(),
  assessment_id    uuid not null references public.assessments(id) on delete cascade,
  position         smallint not null check (position > 0),
  title            text not null check (char_length(btrim(title)) >= 2),
  prompt           text not null,
  task_type        public.task_type not null default 'coding',
  language         text,                          -- e.g. 'javascript', 'jsx', 'sql'
  starter_code     text,
  options          jsonb,                         -- MCQ choices only; the answer key lives in task_checks
  max_points       numeric(6,2) not null default 10 check (max_points > 0),
  created_at       timestamptz not null default now(),
  unique (assessment_id, position) deferrable initially deferred
);

-- Predefined automated checks & MCQ answer keys. Kept separate so candidates can never read them.
create table public.task_checks (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null references public.assessment_tasks(id) on delete cascade,
  name       text not null,
  check_type public.check_type not null,
  spec       jsonb not null default '{}'::jsonb,
  points     numeric(6,2) not null default 1 check (points >= 0),
  position   smallint not null default 1
);
create index task_checks_task_idx on public.task_checks (task_id);

-- Rubric used by AI and human reviewers (transparent, weighted criteria).
create table public.task_rubric_criteria (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.assessment_tasks(id) on delete cascade,
  name        text not null,
  description text not null default '',
  max_points  numeric(6,2) not null check (max_points > 0),
  position    smallint not null default 1
);
create index task_rubric_task_idx on public.task_rubric_criteria (task_id);

create table public.task_skills (
  task_id  uuid not null references public.assessment_tasks(id) on delete cascade,
  skill_id uuid not null references public.skills(id) on delete restrict,
  weight   smallint not null default 1 check (weight between 1 and 5),
  primary key (task_id, skill_id)
);
create index task_skills_skill_idx on public.task_skills (skill_id);

-- ---------- 7. HIRING PIPELINE --------------------------------------
create table public.applications (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  job_id           uuid not null,
  candidate_id     uuid not null,
  stage            public.application_stage not null default 'applied',
  stage_changed_at timestamptz not null default now(),
  decided_by       uuid references public.profiles(id) on delete set null,
  decided_at       timestamptz,
  decision_note    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (id, candidate_id),
  unique (job_id, candidate_id),
  foreign key (job_id, organization_id)       references public.jobs (id, organization_id)       on delete restrict,
  foreign key (candidate_id, organization_id) references public.candidates (id, organization_id) on delete restrict
);
create index applications_org_stage_idx on public.applications (organization_id, stage);
create index applications_job_stage_idx on public.applications (job_id, stage);
create index applications_candidate_idx on public.applications (candidate_id);

create table public.application_stage_history (
  id             bigint generated always as identity primary key,
  application_id uuid not null references public.applications(id) on delete cascade,
  from_stage     public.application_stage,
  to_stage       public.application_stage not null,
  changed_by     uuid references public.profiles(id) on delete set null,
  reason         text,
  changed_at     timestamptz not null default now()
);
create index stage_history_app_idx on public.application_stage_history (application_id, changed_at);

create table public.application_notes (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  author_id      uuid references public.profiles(id) on delete set null,
  body           text not null check (char_length(body) between 1 and 5000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index application_notes_app_idx on public.application_notes (application_id, created_at desc);

-- ---------- 8. INVITATIONS, ATTEMPTS, ANSWERS ------------------------
create table public.invitations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  application_id   uuid not null,
  assessment_id    uuid not null,
  candidate_id     uuid not null,
  email            text not null check (email = lower(email)),   -- snapshot of the address invited
  token_hash       text not null unique,                         -- sha256 hex; raw token only exists in the email link
  status           public.invitation_status not null default 'pending',
  message          text,
  sent_by          uuid references public.profiles(id) on delete set null,
  sent_at          timestamptz not null default now(),
  opened_at        timestamptz,
  completed_at     timestamptz,
  expires_at       timestamptz not null default now() + interval '14 days',
  reminder_count   smallint not null default 0,
  last_reminder_at timestamptz,
  revoked_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (id, candidate_id),
  foreign key (application_id, organization_id) references public.applications (id, organization_id) on delete cascade,
  foreign key (application_id, candidate_id)    references public.applications (id, candidate_id)    on delete cascade,
  foreign key (assessment_id, organization_id)  references public.assessments (id, organization_id)  on delete restrict
);
create unique index invitations_one_active_key on public.invitations (application_id, assessment_id)
  where status in ('pending','opened','started');
create index invitations_org_status_idx   on public.invitations (organization_id, status);
create index invitations_assessment_idx   on public.invitations (assessment_id);
create index invitations_candidate_idx    on public.invitations (candidate_id);
create index invitations_expiry_idx       on public.invitations (expires_at) where status in ('pending','opened','started');

create table public.submissions (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  invitation_id      uuid not null,
  candidate_id       uuid not null,
  attempt_no         smallint not null default 1 check (attempt_no > 0),
  status             public.submission_status not null default 'in_progress',
  started_at         timestamptz not null default now(),
  submitted_at       timestamptz,
  auto_submitted     boolean not null default false,       -- true when the timer ran out
  time_spent_seconds integer check (time_spent_seconds >= 0),
  integrity          jsonb not null default '{}'::jsonb,   -- optional signals, e.g. {"tab_switches":2}
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (invitation_id, attempt_no),
  check (status = 'in_progress' or submitted_at is not null),
  foreign key (invitation_id, organization_id) references public.invitations (id, organization_id) on delete cascade,
  foreign key (invitation_id, candidate_id)    references public.invitations (id, candidate_id)    on delete cascade
);
create index submissions_org_status_idx on public.submissions (organization_id, status);
create index submissions_candidate_idx  on public.submissions (candidate_id);

create table public.submission_answers (
  id               uuid primary key default gen_random_uuid(),
  submission_id    uuid not null references public.submissions(id) on delete cascade,
  task_id          uuid not null references public.assessment_tasks(id) on delete restrict,
  answer_text      text,
  answer_code      text,
  language         text,
  selected_options jsonb,
  repo_url         text,
  saved_at         timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (submission_id, task_id)
);
create index submission_answers_task_idx on public.submission_answers (task_id);

create table public.submission_files (
  id           uuid primary key default gen_random_uuid(),
  answer_id    uuid not null references public.submission_answers(id) on delete cascade,
  storage_path text not null,
  file_name    text not null,
  mime_type    text,
  size_bytes   bigint not null check (size_bytes between 0 and 26214400),   -- 25 MB
  uploaded_at  timestamptz not null default now()
);
create index submission_files_answer_idx on public.submission_files (answer_id);

-- ---------- 9. EVALUATION -------------------------------------------
create table public.evaluations (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null,
  submission_id       uuid not null,
  version             smallint not null default 1,
  is_current          boolean not null default true,
  method              public.evaluation_method not null default 'hybrid',
  total_score         numeric(7,2) not null check (total_score >= 0),
  max_score           numeric(7,2) not null check (max_score > 0),
  percentage          numeric(5,2) generated always as (round(total_score / max_score * 100, 2)) stored,
  override_percentage numeric(5,2) check (override_percentage between 0 and 100),
  override_reason     text,
  final_percentage    numeric(5,2) generated always as
                        (coalesce(override_percentage, round(total_score / max_score * 100, 2))) stored,
  advisory_band       text check (advisory_band in ('strong','good','mixed','weak')),   -- decision support only
  confidence          numeric(3,2) check (confidence between 0 and 1),
  summary             text,
  review_status       public.review_status not null default 'pending_review',
  reviewed_by         uuid references public.profiles(id) on delete set null,
  reviewed_at         timestamptz,
  ai_run_id           uuid references public.ai_runs(id) on delete set null,
  created_at          timestamptz not null default now(),
  check (total_score <= max_score),
  check (override_percentage is null or override_reason is not null),
  unique (submission_id, version),
  foreign key (submission_id, organization_id) references public.submissions (id, organization_id) on delete cascade
);
create unique index evaluations_one_current_key on public.evaluations (submission_id) where is_current;
create index evaluations_org_review_idx on public.evaluations (organization_id, review_status) where is_current;

create table public.task_evaluations (
  id            uuid primary key default gen_random_uuid(),
  evaluation_id uuid not null references public.evaluations(id) on delete cascade,
  task_id       uuid not null references public.assessment_tasks(id) on delete restrict,
  score         numeric(6,2) not null check (score >= 0),
  max_score     numeric(6,2) not null check (max_score > 0),
  auto_score    numeric(6,2),
  ai_score      numeric(6,2),
  checks_passed smallint,
  checks_total  smallint,
  feedback      text,
  details       jsonb not null default '{}'::jsonb,
  check (score <= max_score),
  unique (evaluation_id, task_id)
);

create table public.criterion_scores (
  task_evaluation_id uuid not null references public.task_evaluations(id) on delete cascade,
  criterion_id       uuid not null references public.task_rubric_criteria(id) on delete restrict,
  score              numeric(6,2) not null check (score >= 0),
  rationale          text,
  primary key (task_evaluation_id, criterion_id)
);

create table public.skill_scores (
  evaluation_id uuid not null references public.evaluations(id) on delete cascade,
  skill_id      uuid not null references public.skills(id) on delete restrict,
  score         numeric(5,2) not null check (score between 0 and 100),
  evidence      text,
  primary key (evaluation_id, skill_id)
);
create index skill_scores_skill_idx on public.skill_scores (skill_id);

create table public.evaluation_insights (
  id            uuid primary key default gen_random_uuid(),
  evaluation_id uuid not null references public.evaluations(id) on delete cascade,
  kind          public.insight_kind not null,
  skill_id      uuid references public.skills(id) on delete set null,
  body          text not null,
  position      smallint not null default 1
);
create index evaluation_insights_eval_idx on public.evaluation_insights (evaluation_id, kind);

-- What the CANDIDATE sees. Recruiters decide when it is released.
create table public.candidate_feedback (
  id            uuid primary key default gen_random_uuid(),
  evaluation_id uuid not null unique references public.evaluations(id) on delete cascade,
  body          text not null,
  status        public.feedback_status not null default 'draft',
  released_by   uuid references public.profiles(id) on delete set null,
  released_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (status = 'draft' or released_at is not null)
);

-- ---------- 10. COMPARISON ------------------------------------------
create table public.comparisons (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  job_id          uuid not null,
  name            text not null,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  foreign key (job_id, organization_id) references public.jobs (id, organization_id) on delete cascade
);
create index comparisons_org_idx on public.comparisons (organization_id, created_at desc);

create table public.comparison_items (
  comparison_id  uuid not null references public.comparisons(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  position       smallint not null default 1,
  primary key (comparison_id, application_id)
);

-- ---------- 11. PLATFORM: NOTIFICATIONS, AUDIT, CONSENT --------------
create table public.notifications (
  id              uuid primary key default gen_random_uuid(),
  recipient_id    uuid not null references public.profiles(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  type            text not null,                  -- e.g. 'submission.completed'
  title           text not null,
  body            text,
  entity_type     text,
  entity_id       uuid,
  read_at         timestamptz,
  created_at      timestamptz not null default now()
);
create index notifications_unread_idx on public.notifications (recipient_id, created_at desc) where read_at is null;

create table public.audit_logs (
  id              bigint generated always as identity primary key,
  organization_id uuid references public.organizations(id) on delete cascade,
  actor_id        uuid references public.profiles(id) on delete set null,
  action          text not null,                  -- '<table>.<insert|update|delete>'
  entity_type     text not null,
  entity_id       uuid,
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index audit_logs_org_created_idx on public.audit_logs (organization_id, created_at desc);
create index audit_logs_entity_idx      on public.audit_logs (entity_type, entity_id);

create table public.consent_records (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  kind        text not null check (kind in ('terms','privacy','assessment_data_use','ai_processing')),
  version     text not null,
  accepted_at timestamptz not null default now(),
  unique (profile_id, kind, version)
);
