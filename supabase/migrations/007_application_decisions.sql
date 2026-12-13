-- =====================================================================
-- SkillProof AI  |  007_application_decisions.sql
-- Lets reviewers (incl. hiring managers and technical reviewers) record a hiring
-- decision WITHOUT giving them write access to the rest of the application row.
-- Pipeline stages up to 'submitted' are system-managed and cannot be set by hand.
-- ---------------------------------------------------------------------
create function public.set_application_stage(p_application uuid, p_stage public.application_stage, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_current public.application_stage;
begin
  select organization_id, stage into v_org, v_current from public.applications where id = p_application for update;
  if v_org is null or not private.can_review(v_org) then raise exception 'You do not have permission to change this application'; end if;
  if p_stage in ('applied', 'invited', 'in_progress', 'submitted') then
    raise exception 'The % stage is set automatically', p_stage;
  end if;
  if p_stage = 'shortlisted' and v_current < 'evaluated' then
    raise exception 'Candidates can only be shortlisted after their assessment is evaluated';
  end if;
  update public.applications
     set stage = p_stage, decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(p_note), '')
   where id = p_application;
end $$;
revoke all on function public.set_application_stage(uuid, public.application_stage, text) from public, anon;
grant execute on function public.set_application_stage(uuid, public.application_stage, text) to authenticated;
