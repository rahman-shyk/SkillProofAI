-- Organization-scoped analytics aggregates. security_invoker keeps the
-- underlying row-level policies active for every caller.

create view public.v_job_performance with (security_invoker = true) as
with application_metrics as (
  select
    a.organization_id,
    a.job_id,
    count(*)::int as applications,
    (count(*) filter (where a.stage >= 'invited'::public.application_stage
      and a.stage not in ('rejected'::public.application_stage, 'withdrawn'::public.application_stage)))::int as invited,
    (count(*) filter (where a.stage >= 'in_progress'::public.application_stage
      and a.stage not in ('rejected'::public.application_stage, 'withdrawn'::public.application_stage)))::int as started,
    (count(*) filter (where a.stage >= 'submitted'::public.application_stage
      and a.stage not in ('rejected'::public.application_stage, 'withdrawn'::public.application_stage)))::int as submitted,
    (count(*) filter (where a.stage >= 'evaluated'::public.application_stage
      and a.stage not in ('rejected'::public.application_stage, 'withdrawn'::public.application_stage)))::int as evaluated,
    (count(*) filter (where a.stage >= 'shortlisted'::public.application_stage
      and a.stage not in ('rejected'::public.application_stage, 'withdrawn'::public.application_stage)))::int as shortlisted,
    (count(*) filter (where a.stage = 'hired'::public.application_stage))::int as hired
  from public.applications a
  group by a.organization_id, a.job_id
),
score_metrics as (
  select a.organization_id, a.job_id,
    count(*)::int as score_samples,
    round(avg(e.final_percentage), 1) as avg_score
  from public.evaluations e
  join public.submissions s on s.id = e.submission_id
  join public.invitations i on i.id = s.invitation_id
  join public.applications a on a.id = i.application_id and a.organization_id = e.organization_id
  where e.is_current
  group by a.organization_id, a.job_id
)
select
  j.organization_id,
  j.id as job_id,
  j.title,
  j.status,
  coalesce(am.applications, 0)::int as applications,
  coalesce(am.invited, 0)::int as invited,
  coalesce(am.started, 0)::int as started,
  coalesce(am.submitted, 0)::int as submitted,
  coalesce(am.evaluated, 0)::int as evaluated,
  coalesce(am.shortlisted, 0)::int as shortlisted,
  coalesce(am.hired, 0)::int as hired,
  sm.avg_score,
  coalesce(sm.score_samples, 0)::int as score_samples
from public.jobs j
left join application_metrics am on am.organization_id = j.organization_id and am.job_id = j.id
left join score_metrics sm on sm.organization_id = j.organization_id and sm.job_id = j.id
where j.deleted_at is null;

create view public.v_score_distribution with (security_invoker = true) as
select
  e.organization_id,
  a.job_id,
  least(90::numeric, floor(e.final_percentage / 10) * 10)::int as bucket_start,
  count(*)::int as candidates
from public.evaluations e
join public.submissions s on s.id = e.submission_id
join public.invitations i on i.id = s.invitation_id
join public.applications a on a.id = i.application_id and a.organization_id = e.organization_id
where e.is_current
group by e.organization_id, a.job_id, least(90::numeric, floor(e.final_percentage / 10) * 10)::int;

create view public.v_time_to_stage with (security_invoker = true) as
with stage_times as (
  select
    h.application_id,
    min(h.changed_at) filter (where h.to_stage = 'applied'::public.application_stage) as applied_at,
    min(h.changed_at) filter (where h.to_stage = 'evaluated'::public.application_stage) as evaluated_at,
    min(h.changed_at) filter (where h.to_stage in (
      'shortlisted'::public.application_stage,
      'hired'::public.application_stage,
      'rejected'::public.application_stage
    )) as decision_at
  from public.application_stage_history h
  group by h.application_id
)
select
  a.organization_id,
  a.job_id,
  a.id as application_id,
  case when st.applied_at is not null and st.evaluated_at is not null
    then round((extract(epoch from (st.evaluated_at - st.applied_at)) / 86400)::numeric, 1)
    else null end as days_to_evaluated,
  case when st.applied_at is not null and st.decision_at is not null
    then round((extract(epoch from (st.decision_at - st.applied_at)) / 86400)::numeric, 1)
    else null end as days_to_decision
from public.applications a
left join stage_times st on st.application_id = a.id;

create view public.v_assessment_funnel with (security_invoker = true) as
with invitation_metrics as (
  select
    i.organization_id,
    i.assessment_id,
    (count(*) filter (where i.status <> 'revoked'::public.invitation_status))::int as invited,
    (count(*) filter (where i.status <> 'revoked'::public.invitation_status
      and (i.opened_at is not null
      or i.status in ('opened'::public.invitation_status, 'started'::public.invitation_status, 'completed'::public.invitation_status))))::int as opened,
    (count(*) filter (where i.status <> 'revoked'::public.invitation_status
      and i.status in ('started'::public.invitation_status, 'completed'::public.invitation_status)))::int as started,
    (count(*) filter (where i.status <> 'revoked'::public.invitation_status
      and i.status = 'completed'::public.invitation_status))::int as completed
  from public.invitations i
  group by i.organization_id, i.assessment_id
),
submission_metrics as (
  select
    s.organization_id,
    i.assessment_id,
    round(avg(s.time_spent_seconds) filter (where s.submitted_at is not null), 1) as avg_time_spent_seconds,
    (count(*) filter (where s.submitted_at is not null and s.time_spent_seconds is not null))::int as time_samples
  from public.submissions s
  join public.invitations i on i.id = s.invitation_id and i.organization_id = s.organization_id
  group by s.organization_id, i.assessment_id
)
select
  a.organization_id,
  a.id as assessment_id,
  a.job_id,
  a.title,
  coalesce(im.invited, 0)::int as invited,
  coalesce(im.opened, 0)::int as opened,
  coalesce(im.started, 0)::int as started,
  coalesce(im.completed, 0)::int as completed,
  sm.avg_time_spent_seconds,
  coalesce(sm.time_samples, 0)::int as time_samples
from public.assessments a
left join invitation_metrics im on im.organization_id = a.organization_id and im.assessment_id = a.id
left join submission_metrics sm on sm.organization_id = a.organization_id and sm.assessment_id = a.id
where a.deleted_at is null;

grant select on public.v_job_performance to authenticated;
grant select on public.v_score_distribution to authenticated;
grant select on public.v_time_to_stage to authenticated;
grant select on public.v_assessment_funnel to authenticated;
grant select on public.v_skill_insights to authenticated;
