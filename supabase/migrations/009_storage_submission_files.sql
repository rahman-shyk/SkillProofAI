insert into storage.buckets (id, name, public, file_size_limit)
values ('submission-files', 'submission-files', false, 26214400)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit;

create or replace function private.submission_file_path_matches(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_folders text[];
begin
  v_folders := storage.foldername(p_name);
  if cardinality(v_folders) <> 4 then return false; end if;
  if v_folders[1] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or v_folders[2] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or v_folders[3] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or v_folders[4] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;

  return exists (
    select 1
    from public.submissions s
    join public.invitations i on i.id = s.invitation_id
    join public.assessment_tasks t on t.assessment_id = i.assessment_id
    where s.id = v_folders[3]::uuid
      and s.organization_id = v_folders[1]::uuid
      and s.candidate_id = v_folders[2]::uuid
      and t.id = v_folders[4]::uuid
  );
end;
$$;

grant execute on function private.submission_file_path_matches(text) to authenticated;

drop policy if exists submission_files_candidate_select on storage.objects;
create policy submission_files_candidate_select on storage.objects
for select to authenticated
using (
  bucket_id = 'submission-files'
  and case
    when private.submission_file_path_matches(name) then
      private.is_my_candidate((storage.foldername(name))[2]::uuid)
      or private.is_org_member((storage.foldername(name))[1]::uuid)
    else false
  end
);

drop policy if exists submission_files_candidate_insert on storage.objects;
create policy submission_files_candidate_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'submission-files'
  and case
    when private.submission_file_path_matches(name) then
      private.is_my_candidate((storage.foldername(name))[2]::uuid)
      and private.submission_open_for_edit((storage.foldername(name))[3]::uuid)
    else false
  end
);

drop policy if exists submission_files_candidate_delete on storage.objects;
create policy submission_files_candidate_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'submission-files'
  and case
    when private.submission_file_path_matches(name) then
      private.is_my_candidate((storage.foldername(name))[2]::uuid)
      and private.submission_open_for_edit((storage.foldername(name))[3]::uuid)
    else false
  end
);
