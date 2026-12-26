-- 1. Silence advisor warnings on Supabase's auto-RLS event trigger helper
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;

-- 2. Private schema for internal SECURITY DEFINER helpers (not exposed via Data API)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.is_group_member(target_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.group_members gm
      where gm.group_id = target_group_id
        and gm.user_id = (select auth.uid())
        and gm.left_at is null
    );
$$;

-- Allows active members to see a group, and lets a creator see the group
-- only during creation (before their own group_members row exists).
create or replace function private.can_view_group(
  target_group_id uuid,
  group_created_by uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and (
      exists (
        select 1
        from public.group_members gm
        where gm.group_id = target_group_id
          and gm.user_id = (select auth.uid())
          and gm.left_at is null
      )
      or (
        group_created_by = (select auth.uid())
        and not exists (
          select 1
          from public.group_members gm
          where gm.group_id = target_group_id
            and gm.user_id = (select auth.uid())
        )
      )
    );
$$;

revoke all on function private.is_group_member(uuid) from public, anon;
grant execute on function private.is_group_member(uuid) to authenticated;

revoke all on function private.can_view_group(uuid, uuid) from public, anon;
grant execute on function private.can_view_group(uuid, uuid) to authenticated;

-- 3. Auto-create a profile row whenever a new auth user signs up
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_seed)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Member'
    ),
    new.id::text
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- 4. Guard against authenticated clients reassigning group_members identity columns
create or replace function public.guard_group_member_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    if new.group_id is distinct from old.group_id then
      raise exception 'Cannot move a member to a different group';
    end if;
    if new.user_id is distinct from old.user_id then
      raise exception 'Cannot reassign user_id on a group member directly';
    end if;
  end if;
  return new;
end;
$$;

create trigger group_members_guard_update
  before update on public.group_members
  for each row execute function public.guard_group_member_update();

-- 5. Table privileges (explicit least privilege; Guest/Demo mode uses localStorage)
revoke all on table
  public.profiles,
  public.groups,
  public.group_members,
  public.expenses,
  public.expense_splits,
  public.settlements,
  public.receipts
from anon;

grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update, delete on table
  public.groups,
  public.expenses,
  public.expense_splits,
  public.settlements,
  public.receipts
to authenticated;
grant select, insert, update on table public.group_members to authenticated;

-- 6. Row-Level Security policies

-- profiles
create policy "profiles_select_self_or_groupmate"
  on public.profiles for select
  to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.group_members gm
      where gm.user_id = profiles.id
        and gm.left_at is null
        and private.is_group_member(gm.group_id)
    )
  );

create policy "profiles_insert_self"
  on public.profiles for insert
  to authenticated
  with check (id = (select auth.uid()));

create policy "profiles_update_self"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- groups
create policy "groups_select_member"
  on public.groups for select
  to authenticated
  using (private.can_view_group(id, created_by));

create policy "groups_insert_creator"
  on public.groups for insert
  to authenticated
  with check (created_by = (select auth.uid()));

create policy "groups_update_member"
  on public.groups for update
  to authenticated
  using (private.is_group_member(id))
  with check (private.is_group_member(id));

-- Note: tighten to created_by = (select auth.uid()) later if you add group roles
create policy "groups_delete_member"
  on public.groups for delete
  to authenticated
  using (private.is_group_member(id));

-- group_members (no DELETE policy: use remove_group_member RPC to set left_at)
create policy "group_members_select_member"
  on public.group_members for select
  to authenticated
  using (private.is_group_member(group_id));

create policy "group_members_insert_creator_or_placeholder"
  on public.group_members for insert
  to authenticated
  with check (
    (
      user_id = (select auth.uid())
      and exists (
        select 1
        from public.groups g
        where g.id = group_members.group_id
          and g.created_by = (select auth.uid())
      )
    )
    or (
      private.is_group_member(group_id)
      and user_id is null
    )
  );

create policy "group_members_update_member"
  on public.group_members for update
  to authenticated
  using (private.is_group_member(group_id))
  with check (private.is_group_member(group_id));

-- expenses
create policy "expenses_select_member"
  on public.expenses for select
  to authenticated
  using (private.is_group_member(group_id));

create policy "expenses_insert_member"
  on public.expenses for insert
  to authenticated
  with check (
    private.is_group_member(group_id)
    and (created_by is null or created_by = (select auth.uid()))
  );

create policy "expenses_update_member"
  on public.expenses for update
  to authenticated
  using (private.is_group_member(group_id))
  with check (private.is_group_member(group_id));

create policy "expenses_delete_member"
  on public.expenses for delete
  to authenticated
  using (private.is_group_member(group_id));

-- expense_splits
create policy "expense_splits_select_member"
  on public.expense_splits for select
  to authenticated
  using (private.is_group_member(group_id));

create policy "expense_splits_insert_member"
  on public.expense_splits for insert
  to authenticated
  with check (private.is_group_member(group_id));

create policy "expense_splits_update_member"
  on public.expense_splits for update
  to authenticated
  using (private.is_group_member(group_id))
  with check (private.is_group_member(group_id));

create policy "expense_splits_delete_member"
  on public.expense_splits for delete
  to authenticated
  using (private.is_group_member(group_id));

-- settlements
create policy "settlements_select_member"
  on public.settlements for select
  to authenticated
  using (private.is_group_member(group_id));

create policy "settlements_insert_member"
  on public.settlements for insert
  to authenticated
  with check (
    private.is_group_member(group_id)
    and (created_by is null or created_by = (select auth.uid()))
  );

create policy "settlements_update_member"
  on public.settlements for update
  to authenticated
  using (private.is_group_member(group_id))
  with check (private.is_group_member(group_id));

create policy "settlements_delete_member"
  on public.settlements for delete
  to authenticated
  using (private.is_group_member(group_id));

-- receipts
create policy "receipts_select_member"
  on public.receipts for select
  to authenticated
  using (private.is_group_member(group_id));

create policy "receipts_insert_member"
  on public.receipts for insert
  to authenticated
  with check (
    private.is_group_member(group_id)
    and (uploaded_by is null or uploaded_by = (select auth.uid()))
  );

create policy "receipts_update_member"
  on public.receipts for update
  to authenticated
  using (private.is_group_member(group_id))
  with check (private.is_group_member(group_id));

create policy "receipts_delete_member"
  on public.receipts for delete
  to authenticated
  using (private.is_group_member(group_id));

-- 7. Atomic RPCs (all SECURITY INVOKER so RLS always applies)

create or replace function public.create_group_with_members(
  p_name text,
  p_description text default null,
  p_creator_display_name text default null,
  p_other_members jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_group_id uuid;
  v_creator_name text;
  v_member jsonb;
  v_member_name text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if nullif(trim(coalesce(p_name, '')), '') is null then
    raise exception 'Group name is required';
  end if;

  if jsonb_typeof(coalesce(p_other_members, '[]'::jsonb)) <> 'array' then
    raise exception 'p_other_members must be a JSON array';
  end if;

  select coalesce(
    nullif(trim(coalesce(p_creator_display_name, '')), ''),
    p.display_name,
    'Member'
  )
  into v_creator_name
  from public.profiles p
  where p.id = v_uid;

  insert into public.groups (name, description, created_by)
  values (
    trim(p_name),
    nullif(trim(coalesce(p_description, '')), ''),
    v_uid
  )
  returning id into v_group_id;

  insert into public.group_members (group_id, user_id, display_name, avatar_seed)
  values (
    v_group_id,
    v_uid,
    coalesce(v_creator_name, 'Member'),
    v_uid::text
  );

  for v_member in select * from jsonb_array_elements(coalesce(p_other_members, '[]'::jsonb))
  loop
    v_member_name := nullif(trim(coalesce(v_member ->> 'display_name', '')), '');
    if v_member_name is null then
      raise exception 'Each member must include a non-empty display_name';
    end if;

    insert into public.group_members (group_id, user_id, display_name, avatar_seed)
    values (
      v_group_id,
      null,
      v_member_name,
      nullif(trim(coalesce(v_member ->> 'avatar_seed', '')), '')
    );
  end loop;

  return v_group_id;
end;
$$;

create or replace function public.upsert_expense_with_splits(
  p_group_id uuid,
  p_paid_by_member_id uuid,
  p_description text,
  p_amount_cents bigint,
  p_category text,
  p_split_type text,
  p_occurred_at timestamptz,
  p_splits jsonb,
  p_expense_id uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_expense_id uuid;
  v_split_count integer;
  v_split_total bigint;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Expense amount must be greater than zero';
  end if;

  if jsonb_typeof(coalesce(p_splits, 'null'::jsonb)) <> 'array' then
    raise exception 'p_splits must be a non-empty JSON array';
  end if;

  select count(*), coalesce(sum(s.owed_cents), 0)
  into v_split_count, v_split_total
  from jsonb_to_recordset(p_splits) as s(
    member_id uuid,
    owed_cents bigint,
    share_units integer
  );

  if v_split_count = 0 then
    raise exception 'At least one split share is required';
  end if;

  if v_split_total <> p_amount_cents then
    raise exception 'Split total (% cents) must equal expense amount (% cents)',
      v_split_total, p_amount_cents;
  end if;

  if p_expense_id is null then
    insert into public.expenses (
      group_id,
      paid_by_member_id,
      description,
      amount_cents,
      category,
      split_type,
      occurred_at,
      created_by
    )
    values (
      p_group_id,
      p_paid_by_member_id,
      trim(p_description),
      p_amount_cents,
      p_category,
      p_split_type,
      coalesce(p_occurred_at, now()),
      v_uid
    )
    returning id into v_expense_id;
  else
    update public.expenses
    set
      paid_by_member_id = p_paid_by_member_id,
      description = trim(p_description),
      amount_cents = p_amount_cents,
      category = p_category,
      split_type = p_split_type,
      occurred_at = coalesce(p_occurred_at, occurred_at)
    where id = p_expense_id
      and group_id = p_group_id
    returning id into v_expense_id;

    if v_expense_id is null then
      raise exception 'Expense not found or access denied';
    end if;

    delete from public.expense_splits
    where expense_id = v_expense_id
      and group_id = p_group_id;
  end if;

  insert into public.expense_splits (
    expense_id,
    group_id,
    member_id,
    owed_cents,
    share_units
  )
  select
    v_expense_id,
    p_group_id,
    s.member_id,
    s.owed_cents,
    s.share_units
  from jsonb_to_recordset(p_splits) as s(
    member_id uuid,
    owed_cents bigint,
    share_units integer
  );

  return v_expense_id;
end;
$$;

create or replace function public.remove_group_member(
  p_group_id uuid,
  p_member_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_active_count integer;
  v_net_balance_cents bigint;
  v_member_active boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  -- Serialize concurrent removals in the same group
  perform 1
  from public.groups
  where id = p_group_id
  for update;

  if not found then
    raise exception 'Group not found or access denied';
  end if;

  select (left_at is null)
  into v_member_active
  from public.group_members
  where id = p_member_id
    and group_id = p_group_id;

  if v_member_active is null then
    raise exception 'Member not found in group';
  end if;

  if not v_member_active then
    raise exception 'Member has already been removed';
  end if;

  select count(*)
  into v_active_count
  from public.group_members
  where group_id = p_group_id
    and left_at is null;

  if v_active_count <= 2 then
    raise exception 'A group must keep at least 2 active members';
  end if;

  select
    coalesce((
      select sum(e.amount_cents)
      from public.expenses e
      where e.group_id = p_group_id
        and e.paid_by_member_id = p_member_id
    ), 0)
    - coalesce((
      select sum(es.owed_cents)
      from public.expense_splits es
      where es.group_id = p_group_id
        and es.member_id = p_member_id
    ), 0)
    + coalesce((
      select sum(s.amount_cents)
      from public.settlements s
      where s.group_id = p_group_id
        and s.payer_member_id = p_member_id
    ), 0)
    - coalesce((
      select sum(s.amount_cents)
      from public.settlements s
      where s.group_id = p_group_id
        and s.receiver_member_id = p_member_id
    ), 0)
  into v_net_balance_cents;

  if v_net_balance_cents <> 0 then
    raise exception 'Cannot remove a member with a non-zero balance (% cents)', v_net_balance_cents;
  end if;

  update public.group_members
  set left_at = now()
  where id = p_member_id
    and group_id = p_group_id;
end;
$$;

revoke execute on function public.create_group_with_members(text, text, text, jsonb) from public, anon;
grant execute on function public.create_group_with_members(text, text, text, jsonb) to authenticated;

revoke execute on function public.upsert_expense_with_splits(uuid, uuid, text, bigint, text, text, timestamptz, jsonb, uuid) from public, anon;
grant execute on function public.upsert_expense_with_splits(uuid, uuid, text, bigint, text, text, timestamptz, jsonb, uuid) to authenticated;

revoke execute on function public.remove_group_member(uuid, uuid) from public, anon;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;
