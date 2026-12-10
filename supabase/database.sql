
-- ============================================================
-- SKILLPROOF AI
-- Initial Database Migration
-- PostgreSQL / Supabase
-- ============================================================

begin;

-- ============================================================
-- 1. EXTENSIONS
-- ============================================================

create extension if not exists pgcrypto;

-- ============================================================
-- 2. ENUM TYPES
-- ============================================================

create type public.company_role as enum (
  'owner',
  'admin',
  'recruiter',
  'evaluator',
  'viewer'
);

create type public.job_status as enum (
  'draft',
  'open',
  'paused',
  'closed',
  'archived'
);

create type public.assessment_status as enum (
  'draft',
  'published',
  'archived'
);

create type public.application_status as enum (
  'applied',
  'screening',
  'assessment',
  'interview',
  'offered',
  'hired',
  'rejected',
  'withdrawn'
);

create type public.invitation_status as enum (
  'pending',
  'opened',
  'started',
  'completed',
  'expired',
  'revoked'
);

create type public.submission_status as enum (
  'in_progress',
  'submitted',
  'under_review',
  'evaluated',
  'cancelled'
);

create type public.evaluation_status as enum (
  'pending',
  'processing',
  'completed',
  'failed'
);

create type public.decision_type as enum (
  'advance',
  'reject',
  'hold',
  'hire'
);

create type public.ai_provider as enum (
  'google_gemini'
);

-- ============================================================
-- 3. UPDATED_AT TRIGGER FUNCTION
-- ============================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================
-- 4. USER PROFILES
-- Connected to Supabase Auth
-- ============================================================

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,

  full_name text,
  avatar_url text,
  phone text,
  job_title text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Automatically create profile after signup.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    )
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- ============================================================
-- 5. COMPANIES
-- ============================================================

create table public.companies (
  id uuid primary key default gen_random_uuid(),

  name text not null,
  slug text not null unique,
  description text,
  website text,
  logo_url text,

  industry text,
  company_size text,
  country text,
  timezone text default 'UTC',

  created_by uuid not null references auth.users(id),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (id, created_by)
);

-- ============================================================
-- 6. COMPANY MEMBERS
-- ============================================================

create table public.company_members (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,

  role public.company_role not null default 'recruiter',

  invited_by uuid references auth.users(id),
  joined_at timestamptz not null default now(),

  unique (company_id, user_id),
  unique (id, company_id)
);

-- Automatically add company creator as owner.

create or replace function public.add_company_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.company_members (
    company_id,
    user_id,
    role
  )
  values (
    new.id,
    new.created_by,
    'owner'
  );

  return new;
end;
$$;

create trigger on_company_created
after insert on public.companies
for each row execute procedure public.add_company_owner();

-- ============================================================
-- 7. SECURITY HELPER FUNCTIONS
-- ============================================================

create or replace function public.is_company_member(
  p_company_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = (select auth.uid())
  );
$$;

create or replace function public.has_company_role(
  p_company_id uuid,
  p_roles public.company_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = (select auth.uid())
      and cm.role = any(p_roles)
  );
$$;

-- ============================================================
-- 8. JOBS
-- ============================================================

create table public.jobs (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null references public.companies(id) on delete cascade,

  title text not null,
  department text,
  location text,
  employment_type text,
  workplace_type text,

  description text,
  responsibilities text,
  requirements text,

  salary_min numeric(12,2),
  salary_max numeric(12,2),
  salary_currency text default 'USD',

  status public.job_status not null default 'draft',

  created_by uuid references auth.users(id),

  published_at timestamptz,
  closing_date date,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (id, company_id)
);

-- ============================================================
-- 9. SKILLS
-- ============================================================

create table public.skills (
  id uuid primary key default gen_random_uuid(),

  name text not null,
  normalized_name text not null unique,
  category text,

  created_at timestamptz not null default now()
);

create table public.job_skills (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  job_id uuid not null,
  skill_id uuid not null references public.skills(id),

  importance text default 'required',
  minimum_experience_years numeric(4,1),

  created_at timestamptz not null default now(),

  foreign key (job_id, company_id)
    references public.jobs(id, company_id) on delete cascade,

  unique (job_id, skill_id)
);

-- ============================================================
-- 10. ASSESSMENTS
-- ============================================================

create table public.assessments (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null references public.companies(id) on delete cascade,
  job_id uuid,

  title text not null,
  description text,

  instructions text,

  duration_minutes integer,
  passing_score numeric(5,2),

  status public.assessment_status not null default 'draft',

  randomize_tasks boolean not null default false,
  allow_late_submission boolean not null default false,

  created_by uuid references auth.users(id),

  published_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (id, company_id),

  foreign key (job_id, company_id)
    references public.jobs(id, company_id)
);

-- ============================================================
-- 11. ASSESSMENT TASKS
-- ============================================================

create table public.assessment_tasks (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  assessment_id uuid not null,

  title text not null,
  description text,

  task_type text not null,
  difficulty text,

  instructions text,
  starter_code text,

  expected_output text,

  max_score numeric(7,2) not null default 100,

  time_limit_minutes integer,

  position integer not null default 0,

  configuration jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (id, company_id),
  unique (id, assessment_id, company_id),

  foreign key (assessment_id, company_id)
    references public.assessments(id, company_id) on delete cascade
);

-- ============================================================
-- 12. ASSESSMENT CRITERIA
-- ============================================================

create table public.assessment_criteria (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  task_id uuid not null,

  name text not null,
  description text,

  weight numeric(5,2) not null default 1,
  max_score numeric(7,2) not null default 100,

  evaluation_guidelines text,

  created_at timestamptz not null default now(),

  foreign key (task_id, company_id)
    references public.assessment_tasks(id, company_id) on delete cascade
);

-- ============================================================
-- 13. CANDIDATES
-- ============================================================

create table public.candidates (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null references public.companies(id) on delete cascade,

  full_name text not null,
  email text not null,
  phone text,

  location text,
  linkedin_url text,
  portfolio_url text,

  resume_path text,

  experience_years numeric(5,2),
  current_position text,

  additional_information jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (id, company_id)
);

create index candidates_company_email_idx
on public.candidates(company_id, lower(email));

-- ============================================================
-- 14. APPLICATIONS
-- ============================================================

create table public.applications (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  candidate_id uuid not null,
  job_id uuid not null,

  status public.application_status not null default 'applied',

  source text,
  cover_letter text,

  applied_at timestamptz not null default now(),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (id, company_id),

  foreign key (candidate_id, company_id)
    references public.candidates(id, company_id) on delete cascade,

  foreign key (job_id, company_id)
    references public.jobs(id, company_id) on delete cascade
);

-- ============================================================
-- 15. CANDIDATE INVITATIONS
-- Store only SHA-256 token hashes.
-- Never store raw invitation tokens.
-- ============================================================

create table public.invitations (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  candidate_id uuid not null,
  assessment_id uuid not null,

  application_id uuid,

  token_hash text not null unique,

  status public.invitation_status not null default 'pending',

  invited_email text not null,

  expires_at timestamptz not null,

  opened_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,

  revoked_at timestamptz,

  max_attempts integer not null default 1,
  attempt_count integer not null default 0,

  sent_by uuid references auth.users(id),

  created_at timestamptz not null default now(),

  unique (id, company_id),

  foreign key (candidate_id, company_id)
    references public.candidates(id, company_id) on delete cascade,

  foreign key (assessment_id, company_id)
    references public.assessments(id, company_id) on delete cascade,

  foreign key (application_id, company_id)
    references public.applications(id, company_id) on delete set null (application_id)
);

create index invitations_company_idx
on public.invitations(company_id);

create index invitations_expiry_idx
on public.invitations(expires_at);

-- ============================================================
-- 16. SUBMISSIONS
-- ============================================================

create table public.submissions (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  invitation_id uuid not null unique,

  candidate_id uuid not null,
  assessment_id uuid not null,

  status public.submission_status not null default 'in_progress',

  started_at timestamptz not null default now(),
  submitted_at timestamptz,

  total_score numeric(7,2),
  percentage_score numeric(5,2),

  time_spent_seconds integer,

  candidate_metadata jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (id, company_id),
  unique (id, assessment_id, company_id),

  foreign key (invitation_id, company_id)
    references public.invitations(id, company_id),

  foreign key (candidate_id, company_id)
    references public.candidates(id, company_id),

  foreign key (assessment_id, company_id)
    references public.assessments(id, company_id)
);

-- ============================================================
-- 17. TASK ANSWERS
-- ============================================================

create table public.task_answers (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  submission_id uuid not null,
  task_id uuid not null,

  answer_text text,
  answer_json jsonb,

  code_language text,
  code_content text,

  answer_metadata jsonb not null default '{}'::jsonb,

  started_at timestamptz,
  submitted_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (id, company_id),
  unique (id, task_id, company_id),
  unique (submission_id, task_id),

  foreign key (submission_id, company_id)
    references public.submissions(id, company_id) on delete cascade,

  foreign key (task_id, company_id)
    references public.assessment_tasks(id, company_id)
);

-- ============================================================
-- 18. SUBMISSION FILES
-- ============================================================

create table public.submission_files (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  submission_id uuid not null,
  task_answer_id uuid,

  file_name text not null,
  file_path text not null,

  mime_type text,
  file_size bigint,

  created_at timestamptz not null default now(),

  foreign key (submission_id, company_id)
    references public.submissions(id, company_id) on delete cascade,

  foreign key (task_answer_id, company_id)
    references public.task_answers(id, company_id) on delete set null (task_answer_id)
);

-- ============================================================
-- 19. EVALUATION RUNS
-- Each AI evaluation is retained as a separate run.
-- ============================================================

create table public.evaluation_runs (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  submission_id uuid not null,

  status public.evaluation_status not null default 'pending',

  provider public.ai_provider not null default 'google_gemini',
  model_name text,

  prompt_version text,

  overall_score numeric(7,2),
  overall_percentage numeric(5,2),

  summary text,
  strengths jsonb not null default '[]'::jsonb,
  weaknesses jsonb not null default '[]'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,

  raw_result jsonb,

  error_message text,

  started_at timestamptz,
  completed_at timestamptz,

  created_at timestamptz not null default now(),

  unique (id, company_id),

  foreign key (submission_id, company_id)
    references public.submissions(id, company_id) on delete cascade
);

-- ============================================================
-- 20. TASK EVALUATIONS
-- ============================================================

create table public.task_evaluations (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,

  evaluation_run_id uuid not null,
  task_id uuid not null,
  task_answer_id uuid not null,

  score numeric(7,2),
  max_score numeric(7,2),

  feedback text,

  strengths jsonb not null default '[]'::jsonb,
  improvements jsonb not null default '[]'::jsonb,

  criterion_scores jsonb not null default '[]'::jsonb,

  ai_confidence numeric(5,2),

  created_at timestamptz not null default now(),

  foreign key (evaluation_run_id, company_id)
    references public.evaluation_runs(id, company_id) on delete cascade,

  foreign key (task_id, company_id)
    references public.assessment_tasks(id, company_id),

  foreign key (task_answer_id, company_id)
    references public.task_answers(id, company_id)
);

-- ============================================================
-- 21. OVERALL EVALUATIONS
-- ============================================================

create table public.evaluations (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  submission_id uuid not null,
  evaluation_run_id uuid not null,

  overall_score numeric(7,2),
  percentage_score numeric(5,2),

  technical_score numeric(7,2),
  problem_solving_score numeric(7,2),
  communication_score numeric(7,2),

  recommendation text,

  evaluator_notes text,

  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,

  created_at timestamptz not null default now(),

  foreign key (submission_id, company_id)
    references public.submissions(id, company_id) on delete cascade,

  foreign key (evaluation_run_id, company_id)
    references public.evaluation_runs(id, company_id) on delete cascade
);

-- ============================================================
-- 22. HIRING DECISIONS
-- ============================================================

create table public.hiring_decisions (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  application_id uuid not null,

  decision public.decision_type not null,

  reason text,
  notes text,

  decided_by uuid references auth.users(id),

  created_at timestamptz not null default now(),

  foreign key (application_id, company_id)
    references public.applications(id, company_id) on delete cascade
);

-- ============================================================
-- 23. CANDIDATE STAGE HISTORY
-- ============================================================

create table public.candidate_stage_history (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null,
  application_id uuid not null,

  previous_status public.application_status,
  new_status public.application_status not null,

  notes text,

  changed_by uuid references auth.users(id),

  created_at timestamptz not null default now(),

  foreign key (application_id, company_id)
    references public.applications(id, company_id) on delete cascade
);

-- ============================================================
-- 24. NOTIFICATIONS
-- ============================================================

create table public.notifications (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null references public.companies(id) on delete cascade,

  user_id uuid not null references auth.users(id) on delete cascade,

  title text not null,
  message text,

  notification_type text,

  related_entity_type text,
  related_entity_id uuid,

  is_read boolean not null default false,
  read_at timestamptz,

  created_at timestamptz not null default now()
);

-- ============================================================
-- 25. ACTIVITY LOGS
-- ============================================================

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null references public.companies(id) on delete cascade,

  actor_id uuid references auth.users(id),

  action text not null,

  entity_type text,
  entity_id uuid,

  description text,

  metadata jsonb not null default '{}'::jsonb,

  ip_address inet,

  created_at timestamptz not null default now()
);

-- ============================================================
-- 26. AI RUNS
-- ============================================================

create table public.ai_runs (
  id uuid primary key default gen_random_uuid(),

  company_id uuid not null references public.companies(id) on delete cascade,

  submission_id uuid references public.submissions(id) on delete set null,

  provider public.ai_provider not null default 'google_gemini',
  model_name text,

  operation text not null,

  status public.evaluation_status not null default 'pending',

  prompt_tokens integer,
  completion_tokens integer,
  total_tokens integer,

  estimated_cost numeric(12,6),

  error_message text,

  metadata jsonb not null default '{}'::jsonb,

  started_at timestamptz,
  completed_at timestamptz,

  created_at timestamptz not null default now()
);

-- ============================================================
-- 27. INTEGRITY VALIDATION TRIGGERS
-- ============================================================

-- Ensure candidate, assessment and application match an invitation.

create or replace function public.validate_invitation_relationships()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_candidate uuid;
  v_assessment uuid;
  v_application uuid;
begin
  select candidate_id, assessment_id, application_id
  into v_candidate, v_assessment, v_application
  from public.invitations
  where id = new.invitation_id
    and company_id = new.company_id;

  if not found then
    raise exception 'Invitation does not exist for this company';
  end if;

  if new.candidate_id <> v_candidate
     or new.assessment_id <> v_assessment then
    raise exception 'Submission does not match its invitation';
  end if;

  if v_application is not null then
    if not exists (
      select 1
      from public.applications a
      where a.id = v_application
        and a.candidate_id = new.candidate_id
        and a.company_id = new.company_id
    ) then
      raise exception 'Invitation application does not match candidate';
    end if;
  end if;

  return new;
end;
$$;

create trigger validate_submission_invitation
before insert or update on public.submissions
for each row execute procedure public.validate_invitation_relationships();

-- Ensure an answer's task belongs to its submission's assessment.

create or replace function public.validate_task_answer_relationship()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.submissions s
    join public.assessment_tasks t
      on t.assessment_id = s.assessment_id
     and t.company_id = s.company_id
    where s.id = new.submission_id
      and s.company_id = new.company_id
      and t.id = new.task_id
  ) then
    raise exception 'Task does not belong to the submission assessment';
  end if;

  return new;
end;
$$;

create trigger validate_task_answer
before insert or update on public.task_answers
for each row execute procedure public.validate_task_answer_relationship();

-- Ensure task evaluations match their run and answer.

create or replace function public.validate_task_evaluation_relationship()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.evaluation_runs er
    join public.submissions s
      on s.id = er.submission_id
     and s.company_id = er.company_id
    join public.task_answers ta
      on ta.submission_id = s.id
     and ta.company_id = s.company_id
    where er.id = new.evaluation_run_id
      and er.company_id = new.company_id
      and ta.id = new.task_answer_id
      and ta.task_id = new.task_id
      and s.assessment_id = (
        select t.assessment_id
        from public.assessment_tasks t
        where t.id = new.task_id
          and t.company_id = new.company_id
      )
  ) then
    raise exception 'Task evaluation does not match evaluation run and answer';
  end if;

  return new;
end;
$$;

create trigger validate_task_evaluation
before insert or update on public.task_evaluations
for each row execute procedure public.validate_task_evaluation_relationship();

-- ============================================================
-- 28. UPDATED_AT TRIGGERS
-- ============================================================

create trigger profiles_updated_at
before update on public.profiles
for each row execute procedure public.set_updated_at();

create trigger companies_updated_at
before update on public.companies
for each row execute procedure public.set_updated_at();

create trigger jobs_updated_at
before update on public.jobs
for each row execute procedure public.set_updated_at();

create trigger assessments_updated_at
before update on public.assessments
for each row execute procedure public.set_updated_at();

create trigger assessment_tasks_updated_at
before update on public.assessment_tasks
for each row execute procedure public.set_updated_at();

create trigger candidates_updated_at
before update on public.candidates
for each row execute procedure public.set_updated_at();

create trigger applications_updated_at
before update on public.applications
for each row execute procedure public.set_updated_at();

create trigger submissions_updated_at
before update on public.submissions
for each row execute procedure public.set_updated_at();

create trigger task_answers_updated_at
before update on public.task_answers
for each row execute procedure public.set_updated_at();

-- ============================================================
-- 29. ENABLE ROW LEVEL SECURITY
-- ============================================================

alter table public.profiles enable row level security;
alter table public.companies enable row level security;
alter table public.company_members enable row level security;

alter table public.jobs enable row level security;
alter table public.skills enable row level security;
alter table public.job_skills enable row level security;

alter table public.assessments enable row level security;
alter table public.assessment_tasks enable row level security;
alter table public.assessment_criteria enable row level security;

alter table public.candidates enable row level security;
alter table public.applications enable row level security;
alter table public.invitations enable row level security;

alter table public.submissions enable row level security;
alter table public.task_answers enable row level security;
alter table public.submission_files enable row level security;

alter table public.evaluation_runs enable row level security;
alter table public.task_evaluations enable row level security;
alter table public.evaluations enable row level security;

alter table public.hiring_decisions enable row level security;
alter table public.candidate_stage_history enable row level security;

alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;
alter table public.ai_runs enable row level security;

-- ============================================================
-- 30. PROFILE POLICIES
-- ============================================================

create policy "Users can view their own profile"
on public.profiles
for select to authenticated
using (id = (select auth.uid()));

create policy "Users can update their own profile"
on public.profiles
for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

-- Profile creation is handled by the auth trigger.

-- ============================================================
-- 31. COMPANY POLICIES
-- ============================================================

create policy "Members can view their companies"
on public.companies
for select to authenticated
using (public.is_company_member(id));

create policy "Authenticated users can create companies"
on public.companies
for insert to authenticated
with check (created_by = (select auth.uid()));

create policy "Company admins can update company"
on public.companies
for update to authenticated
using (
  public.has_company_role(
    id,
    array['owner','admin']::public.company_role[]
  )
)
with check (
  public.has_company_role(
    id,
    array['owner','admin']::public.company_role[]
  )
);

-- ============================================================
-- 32. COMPANY MEMBER POLICIES
-- ============================================================

create policy "Members can view company membership"
on public.company_members
for select to authenticated
using (public.is_company_member(company_id));

create policy "Owners and admins can invite members"
on public.company_members
for insert to authenticated
with check (
  user_id <> (select auth.uid())
  and public.has_company_role(
    company_id,
    array['owner','admin']::public.company_role[]
  )
);

-- Do not allow browser clients to modify or delete membership.
-- Use a trusted Edge Function for role changes and removals.

-- ============================================================
-- 33. JOB POLICIES
-- ============================================================

create policy "Company members can view jobs"
on public.jobs
for select to authenticated
using (public.is_company_member(company_id));

create policy "Recruiters and admins can create jobs"
on public.jobs
for insert to authenticated
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

create policy "Recruiters and admins can update jobs"
on public.jobs
for update to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
)
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

create policy "Admins can delete jobs"
on public.jobs
for delete to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin']::public.company_role[]
  )
);

-- ============================================================
-- 34. SKILL POLICIES
-- ============================================================

create policy "Authenticated users can view skills"
on public.skills
for select to authenticated
using (true);

create policy "Company members can view job skills"
on public.job_skills
for select to authenticated
using (public.is_company_member(company_id));

create policy "Recruiters can manage job skills"
on public.job_skills
for all to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
)
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

-- ============================================================
-- 35. ASSESSMENT POLICIES
-- ============================================================

create policy "Members can view assessments"
on public.assessments
for select to authenticated
using (public.is_company_member(company_id));

create policy "Recruiters can create assessments"
on public.assessments
for insert to authenticated
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

create policy "Recruiters can update assessments"
on public.assessments
for update to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
)
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

create policy "Admins can delete assessments"
on public.assessments
for delete to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin']::public.company_role[]
  )
);

-- ============================================================
-- 36. ASSESSMENT TASK POLICIES
-- ============================================================

create policy "Members can view assessment tasks"
on public.assessment_tasks
for select to authenticated
using (public.is_company_member(company_id));

create policy "Recruiters can manage assessment tasks"
on public.assessment_tasks
for all to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
)
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

-- ============================================================
-- 37. ASSESSMENT CRITERIA POLICIES
-- ============================================================

create policy "Members can view assessment criteria"
on public.assessment_criteria
for select to authenticated
using (public.is_company_member(company_id));

create policy "Recruiters can manage assessment criteria"
on public.assessment_criteria
for all to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
)
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

-- ============================================================
-- 38. CANDIDATE POLICIES
-- ============================================================

create policy "Members can view candidates"
on public.candidates
for select to authenticated
using (public.is_company_member(company_id));

create policy "Recruiters can create candidates"
on public.candidates
for insert to authenticated
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

create policy "Recruiters can update candidates"
on public.candidates
for update to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
)
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

create policy "Admins can delete candidates"
on public.candidates
for delete to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin']::public.company_role[]
  )
);

-- ============================================================
-- 39. APPLICATION POLICIES
-- ============================================================

create policy "Members can view applications"
on public.applications
for select to authenticated
using (public.is_company_member(company_id));

create policy "Recruiters can create applications"
on public.applications
for insert to authenticated
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

create policy "Recruiters can update applications"
on public.applications
for update to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
)
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

-- ============================================================
-- 40. INVITATION POLICIES
-- Invitation token validation happens through Edge Functions.
-- ============================================================

create policy "Recruiters can view invitations"
on public.invitations
for select to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter','evaluator']::public.company_role[]
  )
);

create policy "Recruiters can create invitations"
on public.invitations
for insert to authenticated
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

create policy "Recruiters can update invitations"
on public.invitations
for update to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
)
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

-- ============================================================
-- 41. SUBMISSION POLICIES
-- Candidate access is exclusively through Edge Functions.
-- ============================================================

create policy "Members can view submissions"
on public.submissions
for select to authenticated
using (public.is_company_member(company_id));

create policy "Evaluators can update submissions"
on public.submissions
for update to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter','evaluator']::public.company_role[]
  )
)
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter','evaluator']::public.company_role[]
  )
);

-- No authenticated direct insert policy for submissions.
-- Edge Functions create candidate submissions.

-- ============================================================
-- 42. TASK ANSWER POLICIES
-- ============================================================

create policy "Members can view task answers"
on public.task_answers
for select to authenticated
using (public.is_company_member(company_id));

-- Candidate answers are created/updated through Edge Functions.

-- ============================================================
-- 43. SUBMISSION FILE POLICIES
-- ============================================================

create policy "Members can view submission file records"
on public.submission_files
for select to authenticated
using (public.is_company_member(company_id));

-- File records are created through Edge Functions.

-- ============================================================
-- 44. EVALUATION POLICIES
-- ============================================================

create policy "Members can view evaluation runs"
on public.evaluation_runs
for select to authenticated
using (public.is_company_member(company_id));

create policy "Evaluators can view task evaluations"
on public.task_evaluations
for select to authenticated
using (public.is_company_member(company_id));

create policy "Members can view evaluations"
on public.evaluations
for select to authenticated
using (public.is_company_member(company_id));

create policy "Evaluators can add evaluation reviews"
on public.evaluations
for insert to authenticated
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter','evaluator']::public.company_role[]
  )
);

create policy "Evaluators can update evaluation reviews"
on public.evaluations
for update to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter','evaluator']::public.company_role[]
  )
)
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter','evaluator']::public.company_role[]
  )
);

-- AI-generated evaluation records are written by Edge Functions.

-- ============================================================
-- 45. HIRING DECISION POLICIES
-- ============================================================

create policy "Members can view hiring decisions"
on public.hiring_decisions
for select to authenticated
using (public.is_company_member(company_id));

create policy "Recruiters can create hiring decisions"
on public.hiring_decisions
for insert to authenticated
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

-- ============================================================
-- 46. CANDIDATE STAGE HISTORY POLICIES
-- ============================================================

create policy "Members can view candidate stage history"
on public.candidate_stage_history
for select to authenticated
using (public.is_company_member(company_id));

create policy "Recruiters can add candidate stage history"
on public.candidate_stage_history
for insert to authenticated
with check (
  public.has_company_role(
    company_id,
    array['owner','admin','recruiter']::public.company_role[]
  )
);

-- ============================================================
-- 47. NOTIFICATION POLICIES
-- ============================================================

create policy "Users can view their notifications"
on public.notifications
for select to authenticated
using (
  user_id = (select auth.uid())
  and public.is_company_member(company_id)
);

create policy "Users can update their notifications"
on public.notifications
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- Notifications are created by trusted backend functions.

-- ============================================================
-- 48. ACTIVITY LOG POLICIES
-- ============================================================

create policy "Members can view activity logs"
on public.activity_logs
for select to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin']::public.company_role[]
  )
);

-- Logs are written through trusted backend functions.

-- ============================================================
-- 49. AI RUN POLICIES
-- ============================================================

create policy "Admins can view AI usage"
on public.ai_runs
for select to authenticated
using (
  public.has_company_role(
    company_id,
    array['owner','admin']::public.company_role[]
  )
);

-- AI usage records are written by Edge Functions.

-- ============================================================
-- 50. INDEXES
-- ============================================================

create index company_members_user_idx
on public.company_members(user_id);

create index jobs_company_status_idx
on public.jobs(company_id, status);

create index assessments_company_idx
on public.assessments(company_id);

create index assessment_tasks_assessment_idx
on public.assessment_tasks(assessment_id, position);

create index applications_company_status_idx
on public.applications(company_id, status);

create index applications_candidate_idx
on public.applications(candidate_id);

create index invitations_candidate_idx
on public.invitations(candidate_id);

create index submissions_candidate_idx
on public.submissions(candidate_id);

create index submissions_status_idx
on public.submissions(company_id, status);

create index task_answers_submission_idx
on public.task_answers(submission_id);

create index evaluation_runs_submission_idx
on public.evaluation_runs(submission_id);

create index task_evaluations_run_idx
on public.task_evaluations(evaluation_run_id);

create index notifications_user_idx
on public.notifications(user_id, is_read);

create index activity_logs_company_created_idx
on public.activity_logs(company_id, created_at desc);

create index ai_runs_company_created_idx
on public.ai_runs(company_id, created_at desc);

-- ============================================================
-- 51. STORAGE BUCKETS
-- ============================================================

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit
)
values
  ('candidate-resumes', 'candidate-resumes', false, 10485760),
  ('candidate-submissions', 'candidate-submissions', false, 52428800),
  ('company-assets', 'company-assets', false, 5242880)
on conflict (id) do nothing;

-- Company assets use the first folder in the object path
-- as the company UUID.
--
-- Example:
-- company-assets/<company_uuid>/logo.png

create policy "Company members can view company assets"
on storage.objects
for select to authenticated
using (
  bucket_id = 'company-assets'
  and public.is_company_member(
    (storage.foldername(name))[1]::uuid
  )
);

create policy "Company admins can upload company assets"
on storage.objects
for insert to authenticated
with check (
  bucket_id = 'company-assets'
  and public.has_company_role(
    (storage.foldername(name))[1]::uuid,
    array['owner','admin']::public.company_role[]
  )
);

create policy "Company admins can update company assets"
on storage.objects
for update to authenticated
using (
  bucket_id = 'company-assets'
  and public.has_company_role(
    (storage.foldername(name))[1]::uuid,
    array['owner','admin']::public.company_role[]
  )
)
with check (
  bucket_id = 'company-assets'
  and public.has_company_role(
    (storage.foldername(name))[1]::uuid,
    array['owner','admin']::public.company_role[]
  )
);

create policy "Company admins can delete company assets"
on storage.objects
for delete to authenticated
using (
  bucket_id = 'company-assets'
  and public.has_company_role(
    (storage.foldername(name))[1]::uuid,
    array['owner','admin']::public.company_role[]
  )
);

-- Candidate buckets intentionally have no direct authenticated
-- or anonymous storage policies. Access them through Edge Functions.

-- ============================================================
-- 52. FUNCTION PERMISSIONS
-- ============================================================

revoke all on function public.is_company_member(uuid) from public;
revoke all on function public.has_company_role(uuid, public.company_role[]) from public;

grant execute on function public.is_company_member(uuid) to authenticated;
grant execute on function public.has_company_role(uuid, public.company_role[]) to authenticated;

-- ============================================================
-- MIGRATION COMPLETE
-- ============================================================

commit;
