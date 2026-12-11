-- =====================================================================
-- SkillProof AI  |  002_logic.sql
-- Triggers, helper functions, RPCs, reporting views.
-- =====================================================================

-- ---------- helpers --------------------------------------------------
create function private.hash_token(p_token text) returns text
language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(p_token, 'utf8')), 'hex') $$;

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as
$$ begin new.updated_at := now(); return new; end $$;

-- attach updated_at trigger to every table that has the column
do $$
declare t text;
begin
  for t in select table_name from information_schema.columns
           where table_schema = 'public' and column_name = 'updated_at'
  loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function private.set_updated_at()', t);
  end loop;
end $$;

-- ---------- auth -> profile -----------------------------------------
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_type public.account_type;
begin
  v_type := case when new.raw_user_meta_data ->> 'account_type' = 'company_user'
                 then 'company_user'::public.account_type else 'candidate'::public.account_type end;
  insert into public.profiles (id, account_type, full_name, email)
  values (new.id, v_type,
          coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
          lower(new.email));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Link org-scoped candidate records to the account ONLY after the email is verified.
create function private.link_candidates_on_confirm() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.candidates set profile_id = new.id
  where lower(email) = lower(new.email) and profile_id is null and anonymized_at is null;
  return new;
end $$;
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function private.link_candidates_on_confirm();

-- ---------- organization guards -------------------------------------
create function private.guard_last_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner')
     and not exists (select 1 from public.organization_members
                     where organization_id = old.organization_id and role = 'owner' and profile_id <> old.profile_id) then
    raise exception 'An organization must keep at least one owner';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger guard_last_owner before update or delete on public.organization_members
  for each row execute function private.guard_last_owner();

-- ---------- jobs ------------------------------------------------------
create function private.jobs_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.created_by := coalesce(new.created_by, auth.uid()); end if;
  if new.status = 'open' and new.published_at is null then new.published_at := now(); end if;
  return new;
end $$;
create trigger jobs_before_write before insert or update on public.jobs
  for each row execute function private.jobs_before_write();

-- ---------- assessments ----------------------------------------------
-- Publishing requires at least one task. Content is frozen once candidates have been invited.
create function private.assessments_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'published' and old.status <> 'published' then
    if not exists (select 1 from public.assessment_tasks where assessment_id = new.id) then
      raise exception 'Cannot publish an assessment without tasks';
    end if;
    new.published_at := now();
  end if;
  return new;
end $$;
create trigger assessments_before_update before update on public.assessments
  for each row execute function private.assessments_before_update();

create function private.guard_assessment_content() returns trigger
language plpgsql set search_path = '' as $$
declare v_row jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
        v_assessment uuid;
begin
  if tg_table_name = 'assessment_tasks' then
    v_assessment := (v_row ->> 'assessment_id')::uuid;
  else
    select t.assessment_id into v_assessment from public.assessment_tasks t where t.id = (v_row ->> 'task_id')::uuid;
  end if;
  if exists (select 1 from public.invitations where assessment_id = v_assessment) then
    raise exception 'Assessment content is locked: candidates were already invited. Duplicate the assessment to make changes.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger guard_content before insert or update or delete on public.assessment_tasks
  for each row execute function private.guard_assessment_content();
create trigger guard_content before insert or update or delete on public.task_checks
  for each row execute function private.guard_assessment_content();
create trigger guard_content before insert or update or delete on public.task_rubric_criteria
  for each row execute function private.guard_assessment_content();

-- ---------- pipeline automation --------------------------------------
create function private.advance_application(p_app uuid, p_to public.application_stage) returns void
language sql security definer set search_path = '' as
$$ update public.applications set stage = p_to where id = p_app and stage < p_to $$;

create function private.applications_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.stage is distinct from old.stage then new.stage_changed_at := now(); end if;
  return new;
end $$;
create trigger applications_before_update before update on public.applications
  for each row execute function private.applications_before_update();

create function private.log_application_stage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.application_stage_history (application_id, from_stage, to_stage, changed_by)
    values (new.id, null, new.stage, auth.uid());
  elsif new.stage is distinct from old.stage then
    insert into public.application_stage_history (application_id, from_stage, to_stage, changed_by)
    values (new.id, old.stage, new.stage, auth.uid());
  end if;
  return null;
end $$;
create trigger log_stage after insert or update of stage on public.applications
  for each row execute function private.log_application_stage();

-- invitation rules + stage sync
create function private.invitations_before_insert() returns trigger
language plpgsql set search_path = '' as $$
declare v_job uuid; v_status public.assessment_status;
begin
  select job_id, status into v_job, v_status from public.assessments where id = new.assessment_id;
  if v_status <> 'published' then raise exception 'Only published assessments can be sent to candidates'; end if;
  if v_job <> (select job_id from public.applications where id = new.application_id) then
    raise exception 'The assessment does not belong to the job this candidate applied for';
  end if;
  new.email := lower(new.email);
  new.sent_by := coalesce(new.sent_by, auth.uid());
  return new;
end $$;
create trigger invitations_before_insert before insert on public.invitations
  for each row execute function private.invitations_before_insert();

create function private.invitations_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.advance_application(new.application_id, 'invited');
  return null;
end $$;
create trigger invitations_after_insert after insert on public.invitations
  for each row execute function private.invitations_after_insert();

-- submission lifecycle -> invitation + application + recruiter notification
create function private.on_submission_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_app uuid; v_sender uuid; v_name text;
begin
  select i.application_id, i.sent_by, c.full_name into v_app, v_sender, v_name
  from public.invitations i join public.candidates c on c.id = i.candidate_id
  where i.id = new.invitation_id;

  if tg_op = 'INSERT' then
    update public.invitations set status = 'started' where id = new.invitation_id and status in ('pending','opened');
    perform private.advance_application(v_app, 'in_progress');
  elsif new.status = 'submitted' and old.status = 'in_progress' then
    update public.invitations set status = 'completed', completed_at = now() where id = new.invitation_id;
    perform private.advance_application(v_app, 'submitted');
    if v_sender is not null then
      insert into public.notifications (recipient_id, organization_id, type, title, entity_type, entity_id)
      values (v_sender, new.organization_id, 'submission.completed', v_name || ' completed an assessment', 'submission', new.id);
    end if;
  end if;
  return null;
end $$;
create trigger on_submission_change after insert or update of status on public.submissions
  for each row execute function private.on_submission_change();

-- evaluation versioning + stage sync
create function private.evaluations_before_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  select coalesce(max(version), 0) + 1 into new.version from public.evaluations where submission_id = new.submission_id;
  if new.is_current then
    update public.evaluations set is_current = false where submission_id = new.submission_id and is_current;
  end if;
  return new;
end $$;
create trigger evaluations_before_insert before insert on public.evaluations
  for each row execute function private.evaluations_before_insert();

create function private.evaluations_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_app uuid;
begin
  update public.submissions set status = 'evaluated' where id = new.submission_id;
  select i.application_id into v_app from public.submissions s
    join public.invitations i on i.id = s.invitation_id where s.id = new.submission_id;
  perform private.advance_application(v_app, 'evaluated');
  return null;
end $$;
create trigger evaluations_after_insert after insert on public.evaluations
  for each row execute function private.evaluations_after_insert();

create function private.evaluations_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.review_status <> old.review_status and new.review_status <> 'pending_review' then
    new.reviewed_by := auth.uid(); new.reviewed_at := now();
  end if;
  if new.override_percentage is not null and new.override_percentage is distinct from old.override_percentage then
    new.review_status := 'overridden';
  end if;
  return new;
end $$;
create trigger evaluations_before_update before update on public.evaluations
  for each row execute function private.evaluations_before_update();

-- feedback release stamps who/when
create function private.feedback_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'released' and (tg_op = 'INSERT' or old.status <> 'released') then
    new.released_by := auth.uid(); new.released_at := now();
  end if;
  return new;
end $$;
create trigger feedback_before_write before insert or update on public.candidate_feedback
  for each row execute function private.feedback_before_write();

-- ---------- audit log -------------------------------------------------
create function private.forbid_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception '% is append-only', tg_table_name; end $$;
create trigger audit_append_only before update or delete on public.audit_logs
  for each row execute function private.forbid_mutation();

create function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
        v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
        v_row jsonb := coalesce(v_new, v_old);
        v_changed jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_agg(k), '[]'::jsonb) into v_changed
    from jsonb_object_keys(v_new) k
    where v_new -> k is distinct from v_old -> k and k not in ('updated_at', 'stage_changed_at');
    if v_changed = '[]'::jsonb then return null; end if;
  end if;
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  values ((v_row ->> 'organization_id')::uuid, auth.uid(), tg_table_name || '.' || lower(tg_op), tg_table_name,
          (v_row ->> 'id')::uuid,
          case when tg_op = 'UPDATE' then jsonb_build_object('changed', v_changed) else '{}'::jsonb end);
  return null;
end $$;
do $$
declare t text;
begin
  foreach t in array array['jobs','assessments','candidates','applications','invitations','evaluations','team_invitations']
  loop
    execute format('create trigger audit after insert or update or delete on public.%I
                    for each row execute function private.audit_row()', t);
  end loop;
end $$;

-- =====================================================================
-- RPCs (called by the frontend/backend; enforce rules RLS cannot express)
-- =====================================================================

-- Company sign-up: creates the organization and makes the caller its owner.
create function public.create_organization(p_name text, p_slug text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and account_type = 'company_user') then
    raise exception 'Only company accounts can create an organization';
  end if;
  insert into public.organizations (name, slug) values (btrim(p_name), lower(p_slug)) returning id into v_org;
  insert into public.organization_members (organization_id, profile_id, role) values (v_org, auth.uid(), 'owner');
  return v_org;
end $$;

create function public.accept_team_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_inv public.team_invitations; v_email text;
begin
  select email into v_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then raise exception 'Verify your email first'; end if;
  select * into v_inv from public.team_invitations where token_hash = private.hash_token(p_token) for update;
  if not found or v_inv.status <> 'pending' or v_inv.expires_at < now() or v_inv.email <> lower(v_email) then
    raise exception 'Invitation is invalid or expired';
  end if;
  insert into public.organization_members (organization_id, profile_id, role, invited_by)
  values (v_inv.organization_id, auth.uid(), v_inv.role, v_inv.invited_by)
  on conflict (organization_id, profile_id) do nothing;
  update public.team_invitations set status = 'accepted', accepted_by = auth.uid(), accepted_at = now() where id = v_inv.id;
  return v_inv.organization_id;
end $$;

-- Candidate opens the emailed link (after login): proves ownership of the invited email.
create function public.claim_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_inv public.invitations; v_email text;
begin
  select email into v_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then raise exception 'Verify your email first'; end if;
  select * into v_inv from public.invitations where token_hash = private.hash_token(p_token) for update;
  if not found or v_inv.email <> lower(v_email) then raise exception 'Invitation is invalid'; end if;
  if v_inv.status in ('revoked', 'expired') then raise exception 'Invitation is no longer active'; end if;
  if v_inv.expires_at < now() and v_inv.status <> 'completed' then
    update public.invitations set status = 'expired' where id = v_inv.id;
    raise exception 'Invitation has expired';
  end if;
  update public.candidates set profile_id = auth.uid()
    where id = v_inv.candidate_id and (profile_id is null or profile_id = auth.uid());
  update public.invitations
    set status = case when status = 'pending' then 'opened' else status end,
        opened_at = coalesce(opened_at, now())
    where id = v_inv.id;
  return v_inv.id;
end $$;

create function public.start_assessment(p_invitation uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_inv public.invitations; v_max smallint; v_attempts int; v_open uuid;
begin
  select i.* into v_inv from public.invitations i
    join public.candidates c on c.id = i.candidate_id
    where i.id = p_invitation and c.profile_id = auth.uid() for update of i;
  if not found then raise exception 'Invitation not found'; end if;
  if v_inv.status not in ('opened', 'started') or v_inv.expires_at < now() then
    raise exception 'Invitation is not active';
  end if;
  select id into v_open from public.submissions where invitation_id = p_invitation and status = 'in_progress';
  if v_open is not null then return v_open; end if;      -- resume
  select max_attempts into v_max from public.assessments where id = v_inv.assessment_id;
  select count(*) into v_attempts from public.submissions where invitation_id = p_invitation;
  if v_attempts >= v_max then raise exception 'No attempts left'; end if;
  insert into public.submissions (organization_id, invitation_id, candidate_id, attempt_no)
  values (v_inv.organization_id, p_invitation, v_inv.candidate_id, v_attempts + 1) returning id into v_open;
  return v_open;
end $$;

-- Answers may be edited only while in progress and inside the time window (+2 min grace for network lag).
create function private.submission_open_for_edit(p_submission uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.submissions s
    join public.invitations i on i.id = s.invitation_id
    join public.assessments a on a.id = i.assessment_id
    join public.candidates c on c.id = s.candidate_id
    where s.id = p_submission and s.status = 'in_progress' and c.profile_id = auth.uid()
      and now() <= s.started_at + make_interval(mins => a.duration_minutes) + interval '2 minutes')
$$;

create function public.submit_assessment(p_submission uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_sub public.submissions; v_mins smallint;
begin
  select s.* into v_sub from public.submissions s
    join public.candidates c on c.id = s.candidate_id
    where s.id = p_submission and c.profile_id = auth.uid() and s.status = 'in_progress' for update of s;
  if not found then raise exception 'Submission not found or already submitted'; end if;
  select a.duration_minutes into v_mins from public.invitations i
    join public.assessments a on a.id = i.assessment_id where i.id = v_sub.invitation_id;
  update public.submissions set
      status = 'submitted', submitted_at = now(),
      auto_submitted = now() > started_at + make_interval(mins => v_mins),
      time_spent_seconds = least(extract(epoch from now() - started_at)::int, v_mins * 60 + 120)
    where id = p_submission;
end $$;

-- Privacy: erase personal data but keep anonymised scores for analytics.
create function public.anonymize_candidate(p_candidate uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.candidates where id = p_candidate;
  if v_org is null or not exists (select 1 from public.organization_members
        where organization_id = v_org and profile_id = auth.uid() and role in ('owner','admin')) then
    raise exception 'Not allowed';
  end if;
  update public.candidates set full_name = 'Deleted candidate', email = 'deleted+' || id || '@invalid.local',
    phone = null, location = null, headline = null, github_url = null, portfolio_url = null,
    resume_path = null, profile_id = null, anonymized_at = now() where id = p_candidate;
  update public.invitations set email = 'deleted+' || candidate_id || '@invalid.local', token_hash = token_hash || ':erased'
    where candidate_id = p_candidate;
  delete from public.application_notes where application_id in (select id from public.applications where candidate_id = p_candidate);
end $$;

-- ---------- reporting views (RLS applies to the caller) --------------
create view public.v_application_overview with (security_invoker = true) as
select a.id as application_id, a.organization_id, a.job_id, j.title as job_title,
       c.id as candidate_id, c.full_name, c.email, a.stage, a.stage_changed_at,
       e.final_percentage as score, e.review_status, e.advisory_band, e.created_at as evaluated_at
from public.applications a
join public.jobs j       on j.id = a.job_id
join public.candidates c on c.id = a.candidate_id
left join lateral (
  select ev.* from public.evaluations ev
  join public.submissions s on s.id = ev.submission_id
  join public.invitations i on i.id = s.invitation_id
  where i.application_id = a.id and ev.is_current
  order by ev.created_at desc limit 1) e on true;

create view public.v_pipeline_funnel with (security_invoker = true) as
select organization_id, job_id, stage, count(*)::int as applications
from public.applications group by organization_id, job_id, stage;

create view public.v_skill_insights with (security_invoker = true) as
select e.organization_id, ss.skill_id, s.name as skill, s.category,
       count(*)::int as candidates_assessed,
       round(avg(ss.score), 1) as avg_score,
       round(percentile_cont(0.5) within group (order by ss.score)::numeric, 1) as median_score
from public.skill_scores ss
join public.evaluations e on e.id = ss.evaluation_id and e.is_current
join public.skills s on s.id = ss.skill_id
group by e.organization_id, ss.skill_id, s.name, s.category;

-- Everything the dashboard KPI cards need, in one round trip.
create function public.dashboard_kpis(p_org uuid)
returns table (open_jobs int, total_candidates int, awaiting_review int, avg_score numeric,
               completed_assessments int, pending_invitations int, hires int)
language sql stable security invoker set search_path = '' as $$
  select (select count(*)::int from public.jobs where organization_id = p_org and status = 'open' and deleted_at is null),
         (select count(*)::int from public.candidates where organization_id = p_org and anonymized_at is null),
         (select count(*)::int from public.evaluations where organization_id = p_org and is_current and review_status = 'pending_review'),
         (select round(avg(final_percentage), 1) from public.evaluations where organization_id = p_org and is_current),
         (select count(*)::int from public.submissions where organization_id = p_org and status in ('submitted','evaluating','evaluated')),
         (select count(*)::int from public.invitations where organization_id = p_org and status in ('pending','opened','started')),
         (select count(*)::int from public.applications where organization_id = p_org and stage = 'hired')
$$;
