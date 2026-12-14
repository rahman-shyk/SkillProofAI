-- Allow reviewers to create only feedback-generation audit rows for evaluations
-- in their own organization. Existing manager access remains unchanged.
create policy ai_runs_feedback_insert on public.ai_runs for insert to authenticated
  with check (
    purpose = 'feedback_summary'::public.ai_purpose
    and requested_by = auth.uid()
    and subject_type = 'evaluation'
    and private.can_review(organization_id)
    and private.org_of_evaluation(subject_id) = organization_id
  );

create function public.notify_candidate_feedback_released()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient uuid;
begin
  if new.status <> 'released' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'released' then return new; end if;

  select c.profile_id into v_recipient
  from public.evaluations e
  join public.submissions s on s.id = e.submission_id
  join public.candidates c on c.id = s.candidate_id
  where e.id = new.evaluation_id;

  if v_recipient is not null then
    insert into public.notifications (recipient_id, type, title, entity_type, entity_id)
    values (
      v_recipient,
      'feedback.released',
      'New feedback on your assessment',
      'feedback',
      new.id
    );
  end if;
  return new;
end;
$$;

create trigger candidate_feedback_notify_release
  after insert or update of status on public.candidate_feedback
  for each row execute function public.notify_candidate_feedback_released();
