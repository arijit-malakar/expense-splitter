-- 1. Table for shareable, expiring group invites
create table public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  member_id uuid,
  token text not null unique default replace(
    gen_random_uuid()::text || gen_random_uuid()::text,
    '-',
    ''
  ),
  created_by uuid not null references public.profiles(id),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),

  constraint group_invites_expiry_check check (expires_at > created_at),
  -- Composite FK ensures an optional placeholder member belongs to the same group
  constraint group_invites_member_same_group_fkey
    foreign key (group_id, member_id)
    references public.group_members(group_id, id)
);

-- 2. Indexes (token already has a unique index from its constraint)
create index group_invites_group_id_idx on public.group_invites (group_id);
create index group_invites_group_member_idx
  on public.group_invites (group_id, member_id)
  where member_id is not null;
create index group_invites_created_by_idx on public.group_invites (created_by);
create index group_invites_accepted_by_idx
  on public.group_invites (accepted_by)
  where accepted_by is not null;

-- 3. RLS & privileges (active members can view, create, and revoke invites)
alter table public.group_invites enable row level security;

revoke all on table public.group_invites from anon;
grant select, insert, update on table public.group_invites to authenticated;

create policy "group_invites_select_member"
  on public.group_invites for select
  to authenticated
  using (private.is_group_member(group_id));

create policy "group_invites_insert_member"
  on public.group_invites for insert
  to authenticated
  with check (
    private.is_group_member(group_id)
    and created_by = (select auth.uid())
    and accepted_at is null
    and accepted_by is null
  );

create policy "group_invites_update_member"
  on public.group_invites for update
  to authenticated
  using (private.is_group_member(group_id))
  with check (private.is_group_member(group_id));

-- 4. RPC: create an invite (SECURITY INVOKER — RLS enforces active membership)
create or replace function public.create_group_invite(
  p_group_id uuid,
  p_member_id uuid default null
)
returns table (
  id uuid,
  token text,
  expires_at timestamptz
)
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_member_user_id uuid;
  v_member_left_at timestamptz;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_member_id is not null then
    select gm.user_id, gm.left_at
    into v_member_user_id, v_member_left_at
    from public.group_members gm
    where gm.id = p_member_id
      and gm.group_id = p_group_id;

    if not found then
      raise exception 'Member not found in group';
    end if;

    if v_member_left_at is not null then
      raise exception 'Cannot invite a former member; restore them first';
    end if;

    if v_member_user_id is not null then
      raise exception 'This member is already linked to an account';
    end if;
  end if;

  return query
  insert into public.group_invites (group_id, member_id, created_by)
  values (p_group_id, p_member_id, v_uid)
  returning group_invites.id, group_invites.token, group_invites.expires_at;
end;
$$;

-- 5. RPC: preview an invite before joining
-- SECURITY DEFINER because the invited user is not yet a member of the group.
create or replace function public.preview_group_invite(p_token text)
returns table (
  group_name text,
  member_name text,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  return query
  select
    g.name as group_name,
    gm.display_name as member_name,
    gi.expires_at
  from public.group_invites gi
  join public.groups g on g.id = gi.group_id
  left join public.group_members gm
    on gm.id = gi.member_id
   and gm.group_id = gi.group_id
  where gi.token = trim(coalesce(p_token, ''))
    and gi.revoked_at is null
    and gi.accepted_at is null
    and gi.expires_at > now();

  if not found then
    raise exception 'Invite link is invalid, expired, or already used';
  end if;
end;
$$;

-- 6. RPC: accept an invite and join the group (or claim a placeholder member)
-- SECURITY DEFINER because the invited user is not yet a member and
-- guard_group_member_update blocks direct client changes to user_id.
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

  -- Lock the invite row so two people cannot accept the same token simultaneously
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

  -- Prevent duplicate membership rows for the same user in one group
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
    set user_id = v_uid
    where id = v_invite.member_id
      and group_id = v_invite.group_id;
  else
    select
      coalesce(nullif(trim(p.display_name), ''), 'Member'),
      coalesce(nullif(trim(p.avatar_seed), ''), v_uid::text)
    into v_display_name, v_avatar_seed
    from public.profiles p
    where p.id = v_uid;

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

-- 7. RPC execute privileges (authenticated users only)
revoke execute on function public.create_group_invite(uuid, uuid) from public, anon;
grant execute on function public.create_group_invite(uuid, uuid) to authenticated;

revoke execute on function public.preview_group_invite(text) from public, anon;
grant execute on function public.preview_group_invite(text) to authenticated;

revoke execute on function public.accept_group_invite(text) from public, anon;
grant execute on function public.accept_group_invite(text) to authenticated;
