-- =====================================================================
-- SkillProof AI  |  003_rls.sql
-- Row Level Security: tenant isolation + candidate self-access.
-- Candidates never read evaluations, answer keys or rubrics; they only
-- see feedback that a recruiter has explicitly released.
-- Writes that need system privileges (AI scoring, notifications) are done
-- by the backend with the service_role key, which bypasses RLS.
-- =====================================================================

-- ---------- helper functions (private schema is NOT exposed by the API)
create function private.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.organization_members
                  where organization_id = p_org and profile_id = auth.uid()) $$;

create function private.has_org_role(p_org uuid, p_roles public.org_role[]) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.organization_members
                  where organization_id = p_org and profile_id = auth.uid() and role = any (p_roles)) $$;

create function private.can_manage(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select private.has_org_role(p_org, array['owner','admin','recruiter']::public.org_role[]) $$;

create function private.can_review(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select private.has_org_role(p_org, array['owner','admin','recruiter','hiring_manager','technical_reviewer']::public.org_role[]) $$;

create function private.shares_org_with(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.organization_members a
                  join public.organization_members b on b.organization_id = a.organization_id
                  where a.profile_id = auth.uid() and b.profile_id = p_profile) $$;

create function private.is_my_candidate(p_candidate uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.candidates where id = p_candidate and profile_id = auth.uid()) $$;

-- parent -> organization lookups (keep child-table policies one line long)
create function private.org_of_job(p uuid) returns uuid language sql stable security definer set search_path = '' as $$ select organization_id from public.jobs where id = p $$;
create function private.org_of_assessment(p uuid) returns uuid language sql stable security definer set search_path = '' as $$ select organization_id from public.assessments where id = p $$;
create function private.org_of_task(p uuid) returns uuid language sql stable security definer set search_path = '' as
$$ select a.organization_id from public.assessment_tasks t join public.assessments a on a.id = t.assessment_id where t.id = p $$;
create function private.org_of_application(p uuid) returns uuid language sql stable security definer set search_path = '' as $$ select organization_id from public.applications where id = p $$;
create function private.org_of_submission(p uuid) returns uuid language sql stable security definer set search_path = '' as $$ select organization_id from public.submissions where id = p $$;
create function private.org_of_answer(p uuid) returns uuid language sql stable security definer set search_path = '' as
$$ select s.organization_id from public.submission_answers a join public.submissions s on s.id = a.submission_id where a.id = p $$;
create function private.org_of_evaluation(p uuid) returns uuid language sql stable security definer set search_path = '' as $$ select organization_id from public.evaluations where id = p $$;
create function private.org_of_task_evaluation(p uuid) returns uuid language sql stable security definer set search_path = '' as
$$ select e.organization_id from public.task_evaluations te join public.evaluations e on e.id = te.evaluation_id where te.id = p $$;
create function private.org_of_comparison(p uuid) returns uuid language sql stable security definer set search_path = '' as $$ select organization_id from public.comparisons where id = p $$;

-- candidate-side visibility
create function private.owns_submission(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.submissions s join public.candidates c on c.id = s.candidate_id
                  where s.id = p and c.profile_id = auth.uid()) $$;
create function private.candidate_has_job(p_job uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.applications a join public.candidates c on c.id = a.candidate_id
                  where a.job_id = p_job and c.profile_id = auth.uid()) $$;
create function private.candidate_can_view_assessment(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.invitations i join public.candidates c on c.id = i.candidate_id
                  where i.assessment_id = p and c.profile_id = auth.uid()
                    and i.status in ('opened','started','completed')) $$;
create function private.task_in_submission(p_sub uuid, p_task uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.submissions s join public.invitations i on i.id = s.invitation_id
                  join public.assessment_tasks t on t.assessment_id = i.assessment_id
                  where s.id = p_sub and t.id = p_task) $$;
create function private.can_release_feedback_for(p_eval uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.evaluations e join public.submissions s on s.id = e.submission_id
                  join public.candidates c on c.id = s.candidate_id where e.id = p_eval and c.profile_id = auth.uid()) $$;

-- ---------- privileges -----------------------------------------------
revoke all on all tables    in schema public from anon;
revoke all on all functions in schema public from anon, public;
revoke all on all functions in schema private from anon, public;
grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
-- RPC entry points
grant execute on function public.create_organization(text, text), public.accept_team_invitation(text),
  public.claim_invitation(text), public.start_assessment(uuid), public.submit_assessment(uuid),
  public.anonymize_candidate(uuid), public.dashboard_kpis(uuid) to authenticated;
-- column-level limits (RLS cannot restrict columns)
revoke update on public.profiles from authenticated;
grant  update (full_name, avatar_url, phone, timezone, last_seen_at) on public.profiles to authenticated;
revoke update on public.evaluations from authenticated;
grant  update (review_status, override_percentage, override_reason, summary) on public.evaluations to authenticated;
revoke insert, delete on public.evaluations, public.task_evaluations, public.criterion_scores,
  public.skill_scores, public.evaluation_insights, public.submissions, public.application_stage_history,
  public.audit_logs, public.notifications from authenticated;
revoke update on public.submissions, public.audit_logs from authenticated;
revoke update, delete on public.audit_logs from authenticated;
revoke update on public.notifications from authenticated;
grant  update (read_at) on public.notifications to authenticated;
revoke delete on public.organizations from authenticated;
revoke insert on public.organizations from authenticated;   -- via create_organization()

-- ---------- enable RLS everywhere -------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------- generic org-scoped tables: members read, managers write ----
do $$
declare t text;
begin
  foreach t in array array['jobs','candidates','applications','assessments','invitations','comparisons'] loop
    execute format('create policy %I on public.%I for select to authenticated using (private.is_org_member(organization_id))', t || '_member_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (private.can_manage(organization_id)) with check (private.can_manage(organization_id))', t || '_manager_write', t);
  end loop;
end $$;

-- ---------- organizations & people -----------------------------------
create policy org_member_read  on public.organizations for select to authenticated using (private.is_org_member(id));
create policy org_admin_update on public.organizations for update to authenticated
  using (private.has_org_role(id, array['owner','admin']::public.org_role[]))
  with check (private.has_org_role(id, array['owner','admin']::public.org_role[]));

create policy profiles_read   on public.profiles for select to authenticated using (id = auth.uid() or private.shares_org_with(id));
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy members_read on public.organization_members for select to authenticated using (private.is_org_member(organization_id));
create policy members_insert on public.organization_members for insert to authenticated
  with check (private.has_org_role(organization_id, array['owner','admin']::public.org_role[])
              and (role <> 'owner' or private.has_org_role(organization_id, array['owner']::public.org_role[])));
create policy members_update on public.organization_members for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']::public.org_role[])
         and (role <> 'owner' or private.has_org_role(organization_id, array['owner']::public.org_role[])))
  with check (role <> 'owner' or private.has_org_role(organization_id, array['owner']::public.org_role[]));
create policy members_delete on public.organization_members for delete to authenticated
  using (profile_id = auth.uid()
         or (private.has_org_role(organization_id, array['owner','admin']::public.org_role[])
             and (role <> 'owner' or private.has_org_role(organization_id, array['owner']::public.org_role[]))));

create policy team_invites_admin on public.team_invitations for all to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']::public.org_role[]))
  with check (private.has_org_role(organization_id, array['owner','admin']::public.org_role[]) and invited_by = auth.uid());

create policy skills_read  on public.skills for select to authenticated using (organization_id is null or private.is_org_member(organization_id));
create policy skills_write on public.skills for all to authenticated
  using (organization_id is not null and private.can_manage(organization_id))
  with check (organization_id is not null and private.can_manage(organization_id));

-- ---------- candidate self-access on org tables ----------------------
create policy candidates_self_read    on public.candidates   for select to authenticated using (profile_id = auth.uid());
create policy applications_self_read  on public.applications for select to authenticated using (private.is_my_candidate(candidate_id));
create policy invitations_self_read   on public.invitations  for select to authenticated using (private.is_my_candidate(candidate_id));
create policy jobs_candidate_read     on public.jobs         for select to authenticated using (private.candidate_has_job(id));
create policy assessments_candidate_read on public.assessments for select to authenticated using (private.candidate_can_view_assessment(id));

-- ---------- jobs / assessments children -------------------------------
create policy job_skills_read  on public.job_skills for select to authenticated
  using (private.is_org_member(private.org_of_job(job_id)) or private.candidate_has_job(job_id));
create policy job_skills_write on public.job_skills for all to authenticated
  using (private.can_manage(private.org_of_job(job_id))) with check (private.can_manage(private.org_of_job(job_id)));

create policy ai_runs_read   on public.ai_runs for select to authenticated using (private.is_org_member(organization_id));
create policy ai_runs_insert on public.ai_runs for insert to authenticated
  with check (private.can_manage(organization_id) and requested_by = auth.uid());

create policy tasks_read on public.assessment_tasks for select to authenticated
  using (private.is_org_member(private.org_of_assessment(assessment_id)) or private.candidate_can_view_assessment(assessment_id));
create policy tasks_write on public.assessment_tasks for all to authenticated
  using (private.can_manage(private.org_of_assessment(assessment_id))) with check (private.can_manage(private.org_of_assessment(assessment_id)));

-- answer keys, rubrics, skill tags: staff only
create policy task_checks_read   on public.task_checks for select to authenticated using (private.is_org_member(private.org_of_task(task_id)));
create policy task_checks_write  on public.task_checks for all to authenticated
  using (private.can_manage(private.org_of_task(task_id))) with check (private.can_manage(private.org_of_task(task_id)));
create policy task_rubric_read   on public.task_rubric_criteria for select to authenticated using (private.is_org_member(private.org_of_task(task_id)));
create policy task_rubric_write  on public.task_rubric_criteria for all to authenticated
  using (private.can_manage(private.org_of_task(task_id))) with check (private.can_manage(private.org_of_task(task_id)));
create policy task_skills_read   on public.task_skills for select to authenticated using (private.is_org_member(private.org_of_task(task_id)));
create policy task_skills_write  on public.task_skills for all to authenticated
  using (private.can_manage(private.org_of_task(task_id))) with check (private.can_manage(private.org_of_task(task_id)));

-- ---------- pipeline children ----------------------------------------
create policy stage_history_read on public.application_stage_history for select to authenticated
  using (private.is_org_member(private.org_of_application(application_id)));
create policy notes_read   on public.application_notes for select to authenticated using (private.is_org_member(private.org_of_application(application_id)));
create policy notes_insert on public.application_notes for insert to authenticated
  with check (private.is_org_member(private.org_of_application(application_id)) and author_id = auth.uid());
create policy notes_modify on public.application_notes for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy notes_delete on public.application_notes for delete to authenticated using (author_id = auth.uid());

create policy comparison_items_read  on public.comparison_items for select to authenticated using (private.is_org_member(private.org_of_comparison(comparison_id)));
create policy comparison_items_write on public.comparison_items for all to authenticated
  using (private.can_manage(private.org_of_comparison(comparison_id))) with check (private.can_manage(private.org_of_comparison(comparison_id)));

-- ---------- submissions -----------------------------------------------
create policy submissions_member_read on public.submissions for select to authenticated using (private.is_org_member(organization_id));
create policy submissions_self_read   on public.submissions for select to authenticated using (private.is_my_candidate(candidate_id));

create policy answers_member_read on public.submission_answers for select to authenticated using (private.is_org_member(private.org_of_submission(submission_id)));
create policy answers_self_read   on public.submission_answers for select to authenticated using (private.owns_submission(submission_id));
create policy answers_self_insert on public.submission_answers for insert to authenticated
  with check (private.submission_open_for_edit(submission_id) and private.task_in_submission(submission_id, task_id));
create policy answers_self_update on public.submission_answers for update to authenticated
  using (private.submission_open_for_edit(submission_id))
  with check (private.submission_open_for_edit(submission_id) and private.task_in_submission(submission_id, task_id));

create policy files_member_read on public.submission_files for select to authenticated using (private.is_org_member(private.org_of_answer(answer_id)));
create policy files_self_read   on public.submission_files for select to authenticated
  using (private.owns_submission((select submission_id from public.submission_answers where id = answer_id)));
create policy files_self_write  on public.submission_files for insert to authenticated
  with check (private.submission_open_for_edit((select submission_id from public.submission_answers where id = answer_id)));
create policy files_self_delete on public.submission_files for delete to authenticated
  using (private.submission_open_for_edit((select submission_id from public.submission_answers where id = answer_id)));

-- ---------- evaluation (staff only) ----------------------------------
create policy evaluations_read   on public.evaluations for select to authenticated using (private.is_org_member(organization_id));
create policy evaluations_review on public.evaluations for update to authenticated
  using (private.can_review(organization_id)) with check (private.can_review(organization_id));
create policy task_eval_read   on public.task_evaluations    for select to authenticated using (private.is_org_member(private.org_of_evaluation(evaluation_id)));
create policy criterion_read   on public.criterion_scores    for select to authenticated using (private.is_org_member(private.org_of_task_evaluation(task_evaluation_id)));
create policy skill_scores_read on public.skill_scores       for select to authenticated using (private.is_org_member(private.org_of_evaluation(evaluation_id)));
create policy insights_read    on public.evaluation_insights for select to authenticated using (private.is_org_member(private.org_of_evaluation(evaluation_id)));

create policy feedback_member_read on public.candidate_feedback for select to authenticated using (private.is_org_member(private.org_of_evaluation(evaluation_id)));
create policy feedback_member_write on public.candidate_feedback for all to authenticated
  using (private.can_review(private.org_of_evaluation(evaluation_id))) with check (private.can_review(private.org_of_evaluation(evaluation_id)));
create policy feedback_self_read on public.candidate_feedback for select to authenticated
  using (status = 'released' and private.can_release_feedback_for(evaluation_id));

-- ---------- platform tables -------------------------------------------
create policy notifications_own_read   on public.notifications for select to authenticated using (recipient_id = auth.uid());
create policy notifications_own_update on public.notifications for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
create policy audit_admin_read on public.audit_logs for select to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']::public.org_role[]));
create policy consent_own_read   on public.consent_records for select to authenticated using (profile_id = auth.uid());
create policy consent_own_insert on public.consent_records for insert to authenticated with check (profile_id = auth.uid());
