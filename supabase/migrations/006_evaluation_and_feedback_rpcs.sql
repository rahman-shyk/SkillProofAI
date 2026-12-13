-- =====================================================================
-- SkillProof AI  |  006_evaluation_and_feedback_rpcs.sql
--  1. record_evaluation(jsonb)      atomic write of a full evaluation (service_role only)
--  2. my_released_feedback()        candidate reads released feedback + context safely
--  3. expire_overdue_invitations()  housekeeping, run from pg_cron or an Edge Function
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. record_evaluation
-- Called ONLY by the evaluate-submission Edge Function (service_role key).
-- Payload (all ids are uuids):
-- {
--   "submission_id": "...", "method": "hybrid|automated|ai|human", "ai_run_id": null,
--   "advisory_band": "strong|good|mixed|weak", "confidence": 0.82, "summary": "text",
--   "tasks":   [{ "task_id": "...", "score": 45, "max_score": 60, "auto_score": 20, "ai_score": 25,
--                 "checks_passed": 3, "checks_total": 4, "feedback": "text", "details": {},
--                 "criteria": [{ "criterion_id": "...", "score": 8, "rationale": "text" }] }],
--   "skills":  [{ "skill_id": "...", "score": 80, "evidence": "text" }],
--   "insights":[{ "kind": "strength|improvement|risk", "skill_id": null, "body": "text", "position": 1 }],
--   "feedback_body": "draft text for the candidate"   -- optional
-- }
-- Totals are computed from the tasks array. Triggers then mark the submission
-- 'evaluated' and move the application to the 'evaluated' stage.
-- ---------------------------------------------------------------------
create function public.record_evaluation(p_payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_sub      public.submissions;
  v_eval     uuid;
  v_te       uuid;
  v_task     jsonb;
  v_crit     jsonb;
  v_total    numeric := 0;
  v_max      numeric := 0;
  v_sender   uuid;
  v_name     text;
begin
  select * into v_sub from public.submissions where id = (p_payload ->> 'submission_id')::uuid for update;
  if not found then raise exception 'Submission not found'; end if;
  if v_sub.status not in ('submitted', 'evaluating', 'evaluated', 'evaluation_failed') then
    raise exception 'Submission is not ready for evaluation (status: %)', v_sub.status;
  end if;
  if jsonb_array_length(coalesce(p_payload -> 'tasks', '[]'::jsonb)) = 0 then
    raise exception 'At least one task result is required';
  end if;

  select coalesce(sum((t ->> 'score')::numeric), 0), coalesce(sum((t ->> 'max_score')::numeric), 0)
    into v_total, v_max
  from jsonb_array_elements(p_payload -> 'tasks') t;

  insert into public.evaluations (organization_id, submission_id, method, total_score, max_score,
                                  advisory_band, confidence, summary, ai_run_id)
  values (v_sub.organization_id, v_sub.id,
          coalesce((p_payload ->> 'method')::public.evaluation_method, 'hybrid'),
          least(v_total, v_max), v_max,
          nullif(p_payload ->> 'advisory_band', ''), (p_payload ->> 'confidence')::numeric,
          p_payload ->> 'summary', nullif(p_payload ->> 'ai_run_id', '')::uuid)
  returning id into v_eval;

  for v_task in select * from jsonb_array_elements(p_payload -> 'tasks') loop
    insert into public.task_evaluations (evaluation_id, task_id, score, max_score, auto_score, ai_score,
                                         checks_passed, checks_total, feedback, details)
    values (v_eval, (v_task ->> 'task_id')::uuid, (v_task ->> 'score')::numeric, (v_task ->> 'max_score')::numeric,
            (v_task ->> 'auto_score')::numeric, (v_task ->> 'ai_score')::numeric,
            (v_task ->> 'checks_passed')::smallint, (v_task ->> 'checks_total')::smallint,
            v_task ->> 'feedback', coalesce(v_task -> 'details', '{}'::jsonb))
    returning id into v_te;
    for v_crit in select * from jsonb_array_elements(coalesce(v_task -> 'criteria', '[]'::jsonb)) loop
      insert into public.criterion_scores (task_evaluation_id, criterion_id, score, rationale)
      values (v_te, (v_crit ->> 'criterion_id')::uuid, (v_crit ->> 'score')::numeric, v_crit ->> 'rationale');
    end loop;
  end loop;

  insert into public.skill_scores (evaluation_id, skill_id, score, evidence)
  select v_eval, (s ->> 'skill_id')::uuid, (s ->> 'score')::numeric, s ->> 'evidence'
  from jsonb_array_elements(coalesce(p_payload -> 'skills', '[]'::jsonb)) s;

  insert into public.evaluation_insights (evaluation_id, kind, skill_id, body, position)
  select v_eval, (i ->> 'kind')::public.insight_kind, nullif(i ->> 'skill_id', '')::uuid, i ->> 'body',
         coalesce((i ->> 'position')::smallint, 1)
  from jsonb_array_elements(coalesce(p_payload -> 'insights', '[]'::jsonb)) i;

  if nullif(btrim(p_payload ->> 'feedback_body'), '') is not null then
    insert into public.candidate_feedback (evaluation_id, body, status)
    values (v_eval, p_payload ->> 'feedback_body', 'draft');
  end if;

  select i.sent_by, c.full_name into v_sender, v_name
  from public.invitations i join public.candidates c on c.id = i.candidate_id where i.id = v_sub.invitation_id;
  if v_sender is not null then
    insert into public.notifications (recipient_id, organization_id, type, title, entity_type, entity_id)
    values (v_sender, v_sub.organization_id, 'evaluation.ready', 'Evaluation ready for ' || v_name, 'evaluation', v_eval);
  end if;

  return v_eval;
end $$;
revoke all on function public.record_evaluation(jsonb) from public, anon, authenticated;
grant execute on function public.record_evaluation(jsonb) to service_role;

-- ---------------------------------------------------------------------
-- 2. my_released_feedback
-- Candidates cannot read evaluations (by design), so they could not tell which
-- assessment a feedback row belongs to. This returns ONLY released feedback plus
-- the assessment/job titles. No scores, notes or internal data.
-- ---------------------------------------------------------------------
create function public.my_released_feedback()
returns table (feedback_id uuid, body text, released_at timestamptz, assessment_title text,
               job_title text, submitted_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.id, f.body, f.released_at, a.title, j.title, s.submitted_at
  from public.candidate_feedback f
  join public.evaluations e  on e.id = f.evaluation_id and e.is_current
  join public.submissions s  on s.id = e.submission_id
  join public.candidates c   on c.id = s.candidate_id
  join public.invitations i  on i.id = s.invitation_id
  join public.assessments a  on a.id = i.assessment_id
  join public.jobs j         on j.id = a.job_id
  where f.status = 'released' and c.profile_id = auth.uid()
  order by f.released_at desc
$$;
revoke all on function public.my_released_feedback() from public, anon;
grant execute on function public.my_released_feedback() to authenticated;

-- ---------------------------------------------------------------------
-- 3. expire_overdue_invitations  (does not touch invitations already started)
-- Schedule in Supabase: select cron.schedule('expire-invitations', '*/15 * * * *',
--                                            $$select public.expire_overdue_invitations()$$);
-- ---------------------------------------------------------------------
create function public.expire_overdue_invitations() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  update public.invitations set status = 'expired'
  where status in ('pending', 'opened') and expires_at < now();
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.expire_overdue_invitations() from public, anon, authenticated;
grant execute on function public.expire_overdue_invitations() to service_role;
