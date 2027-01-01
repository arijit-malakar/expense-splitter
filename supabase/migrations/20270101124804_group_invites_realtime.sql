-- 1. Enable Supabase Realtime for group_invites (idempotent)
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'group_invites'
  ) then
    alter publication supabase_realtime add table public.group_invites;
  end if;
end;
$$;

-- 2. Sync avatar_seed from profile when claiming a placeholder invite (Option A)
create or replace function public.accept_group_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_invite public.group_invites%rowtype;
  v_existing_left_at timestamptz;
  v_member_user_id uuid;
  v_member_left_at timestamptz;
  v_display_name text;
  v_avatar_seed text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_invite
  from public.group_invites gi
  where gi.token = trim(coalesce(p_token, ''))
  for update;

  if not found then
    raise exception 'Invite link not found';
  end if;

  if v_invite.revoked_at is not null then
    raise exception 'This invite link has been revoked';
  end if;

  if v_invite.accepted_at is not null then
    raise exception 'This invite link has already been used';
  end if;

  if v_invite.expires_at <= now() then
    raise exception 'This invite link has expired';
  end if;

  select gm.left_at
  into v_existing_left_at
  from public.group_members gm
  where gm.group_id = v_invite.group_id
    and gm.user_id = v_uid;

  if found then
    if v_existing_left_at is null then
      raise exception 'You are already a member of this group';
    end if;
    raise exception 'You were previously removed from this group; ask a member to restore you';
  end if;

  select
    coalesce(nullif(trim(p.display_name), ''), 'Member'),
    coalesce(nullif(trim(p.avatar_seed), ''), v_uid::text)
  into v_display_name, v_avatar_seed
  from public.profiles p
  where p.id = v_uid;

  if v_invite.member_id is not null then
    select gm.user_id, gm.left_at
    into v_member_user_id, v_member_left_at
    from public.group_members gm
    where gm.id = v_invite.member_id
      and gm.group_id = v_invite.group_id
    for update;

    if not found then
      raise exception 'Target member no longer exists in this group';
    end if;

    if v_member_left_at is not null then
      raise exception 'Target member has been removed from this group';
    end if;

    if v_member_user_id is not null then
      raise exception 'Target member is already linked to another account';
    end if;

    update public.group_members
    set
      user_id = v_uid,
      avatar_seed = coalesce(v_avatar_seed, v_uid::text)
    where id = v_invite.member_id
      and group_id = v_invite.group_id;
  else
    insert into public.group_members (group_id, user_id, display_name, avatar_seed)
    values (
      v_invite.group_id,
      v_uid,
      coalesce(v_display_name, 'Member'),
      coalesce(v_avatar_seed, v_uid::text)
    );
  end if;

  update public.group_invites
  set
    accepted_by = v_uid,
    accepted_at = now()
  where id = v_invite.id;

  return v_invite.group_id;
end;
$$;

revoke execute on function public.accept_group_invite(text) from public, anon;
grant execute on function public.accept_group_invite(text) to authenticated;