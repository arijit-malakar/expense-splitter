-- 1. Atomic RPC for GroupSettingsModal saves (SECURITY INVOKER — RLS applies)
create or replace function public.update_group_settings(
  p_group_id uuid,
  p_name text,
  p_description text default null,
  p_restore_member_ids uuid[] default '{}',
  p_new_members jsonb default '[]'::jsonb,
  p_remove_member_ids uuid[] default '{}'
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_member jsonb;
  v_member_name text;
  v_remove_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  if nullif(trim(coalesce(p_name, '')), '') is null then
    raise exception 'Group name is required';
  end if;

  if jsonb_typeof(coalesce(p_new_members, '[]'::jsonb)) <> 'array' then
    raise exception 'p_new_members must be a JSON array';
  end if;

  -- Lock the group row first so concurrent edits serialize cleanly
  perform 1
  from public.groups
  where id = p_group_id
  for update;

  if not found then
    raise exception 'Group not found or access denied';
  end if;

  -- 1. Update group metadata
  update public.groups
  set
    name = trim(p_name),
    description = nullif(trim(coalesce(p_description, '')), '')
  where id = p_group_id;

  -- 2. Restore former members BEFORE removals so active count stays >= 2
  if coalesce(array_length(p_restore_member_ids, 1), 0) > 0 then
    update public.group_members
    set left_at = null
    where group_id = p_group_id
      and id = any(p_restore_member_ids)
      and left_at is not null;
  end if;

  -- 3. Insert newly added placeholder members BEFORE removals
  for v_member in select * from jsonb_array_elements(coalesce(p_new_members, '[]'::jsonb))
  loop
    v_member_name := nullif(trim(coalesce(v_member ->> 'display_name', '')), '');
    if v_member_name is null then
      raise exception 'Each member must include a non-empty display_name';
    end if;

    insert into public.group_members (group_id, user_id, display_name, avatar_seed)
    values (
      p_group_id,
      null,
      v_member_name,
      nullif(trim(coalesce(v_member ->> 'avatar_seed', '')), '')
    );
  end loop;

  -- 4. Remove members via existing guard RPC (rolls back everything if any fails)
  foreach v_remove_id in array coalesce(p_remove_member_ids, '{}')
  loop
    perform public.remove_group_member(p_group_id, v_remove_id);
  end loop;
end;
$$;

revoke execute on function public.update_group_settings(uuid, text, text, uuid[], jsonb, uuid[]) from public, anon;
grant execute on function public.update_group_settings(uuid, text, text, uuid[], jsonb, uuid[]) to authenticated;

-- 2. Enable Supabase Realtime for the 5 ledger tables (idempotent)
do $$
declare
  tbl text;
  tables text[] := array[
    'groups',
    'group_members',
    'expenses',
    'expense_splits',
    'settlements'
  ];
begin
  foreach tbl in array tables loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I;', tbl);
    end if;
  end loop;
end;
$$;