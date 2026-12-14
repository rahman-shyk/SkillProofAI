-- SkillProof AI | 005_dashboard_support.sql
-- Adds the columns the dashboard needs to v_application_overview
-- (evaluation_id to fetch the skill breakdown, years_experience for the profile card).
-- CREATE OR REPLACE VIEW may only append columns, so the originals keep their order.
create or replace view public.v_application_overview with (security_invoker = true) as
select a.id as application_id, a.organization_id, a.job_id, j.title as job_title,
       c.id as candidate_id, c.full_name, c.email, a.stage, a.stage_changed_at,
       e.final_percentage as score, e.review_status, e.advisory_band, e.created_at as evaluated_at,
       e.id as evaluation_id, c.years_experience
from public.applications a
join public.jobs j       on j.id = a.job_id
join public.candidates c on c.id = a.candidate_id
left join lateral (
  select ev.* from public.evaluations ev
  join public.submissions s on s.id = ev.submission_id
  join public.invitations i on i.id = s.invitation_id
  where i.application_id = a.id and ev.is_current
  order by ev.created_at desc limit 1) e on true;

grant select on public.v_application_overview to authenticated;
