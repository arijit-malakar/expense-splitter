-- 1. Shared updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Tables (in foreign-key dependency order)

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  avatar_seed text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  display_name text not null,
  avatar_seed text,
  joined_at timestamptz not null default now(),
  left_at timestamptz,

  -- Lets child tables enforce same-group composite foreign keys
  constraint group_members_group_id_id_key unique (group_id, id)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  paid_by_member_id uuid not null,
  description text not null,
  amount_cents bigint not null check (amount_cents > 0),
  category text not null check (
    category in ('food', 'transport', 'lodging', 'entertainment', 'shopping', 'utilities', 'other')
  ),
  split_type text not null check (
    split_type in ('equal', 'exact', 'shares', 'percentages')
  ),
  occurred_at timestamptz not null default now(),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint expenses_group_id_id_key unique (group_id, id),
  constraint expenses_paid_by_same_group_fkey
    foreign key (group_id, paid_by_member_id)
    references public.group_members(group_id, id)
);

create table public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null,
  group_id uuid not null,
  member_id uuid not null,
  owed_cents bigint not null check (owed_cents >= 0),
  share_units integer check (share_units >= 0),

  constraint expense_splits_expense_member_key unique (expense_id, member_id),
  constraint expense_splits_expense_same_group_fkey
    foreign key (group_id, expense_id)
    references public.expenses(group_id, id) on delete cascade,
  constraint expense_splits_member_same_group_fkey
    foreign key (group_id, member_id)
    references public.group_members(group_id, id)
);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  payer_member_id uuid not null,
  receiver_member_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  occurred_at timestamptz not null default now(),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint settlements_distinct_members_check check (payer_member_id <> receiver_member_id),
  constraint settlements_payer_same_group_fkey
    foreign key (group_id, payer_member_id)
    references public.group_members(group_id, id),
  constraint settlements_receiver_same_group_fkey
    foreign key (group_id, receiver_member_id)
    references public.group_members(group_id, id)
);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  expense_id uuid references public.expenses(id) on delete set null,
  uploaded_by uuid references public.profiles(id),
  storage_path text not null unique,
  mime_type text not null,
  byte_size integer not null check (byte_size > 0),
  parsed_draft jsonb,
  created_at timestamptz not null default now()
);

-- 3. Indexes (Postgres does not auto-index foreign keys)

create index groups_created_by_idx on public.groups (created_by);

create unique index group_members_group_user_uidx
  on public.group_members (group_id, user_id)
  where user_id is not null;
create index group_members_user_id_idx on public.group_members (user_id);

create index expenses_group_occurred_idx on public.expenses (group_id, occurred_at desc);
create index expenses_group_paid_by_idx on public.expenses (group_id, paid_by_member_id);
create index expenses_created_by_idx on public.expenses (created_by);

create index expense_splits_group_expense_idx on public.expense_splits (group_id, expense_id);
create index expense_splits_group_member_idx on public.expense_splits (group_id, member_id);

create index settlements_group_occurred_idx on public.settlements (group_id, occurred_at desc);
create index settlements_group_payer_idx on public.settlements (group_id, payer_member_id);
create index settlements_group_receiver_idx on public.settlements (group_id, receiver_member_id);
create index settlements_created_by_idx on public.settlements (created_by);

create index receipts_group_id_idx on public.receipts (group_id);
create index receipts_expense_id_idx on public.receipts (expense_id);
create index receipts_uploaded_by_idx on public.receipts (uploaded_by);

-- 4. updated_at triggers

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger groups_set_updated_at
  before update on public.groups
  for each row execute function public.set_updated_at();

create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

create trigger settlements_set_updated_at
  before update on public.settlements
  for each row execute function public.set_updated_at();

-- 5. Enable RLS on every public table (default-deny until policies are added)

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlements enable row level security;
alter table public.receipts enable row level security;