-- Run this once in the Supabase Dashboard: SQL Editor -> New query -> Run.
-- This creates the database structure and the security rules for Split Simple.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  description text not null,
  amount numeric(12,2) not null check (amount > 0),
  paid_by_member_id uuid not null references public.group_members(id) on delete restrict,
  split_type text not null check (split_type in ('equal', 'percentage', 'custom')),
  expense_date date not null default current_date,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  member_id uuid not null references public.group_members(id) on delete restrict,
  amount numeric(12,2) not null check (amount >= 0)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  from_member_id uuid not null references public.group_members(id) on delete restrict,
  to_member_id uuid not null references public.group_members(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  payment_date date not null default current_date,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (from_member_id <> to_member_id)
);

create index if not exists group_members_group_id_idx on public.group_members(group_id);
create index if not exists expenses_group_id_idx on public.expenses(group_id);
create index if not exists expense_splits_expense_id_idx on public.expense_splits(expense_id);
create index if not exists payments_group_id_idx on public.payments(group_id);

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.payments enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.groups, public.group_members, public.expenses, public.expense_splits, public.payments to authenticated;

create policy "Users manage their own profile" on public.profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "Owners manage their groups" on public.groups for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "Owners manage group members" on public.group_members for all to authenticated using (exists (select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid())) with check (exists (select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid()));
create policy "Owners manage expenses" on public.expenses for all to authenticated using (exists (select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid())) with check (exists (select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid()));
create policy "Owners manage splits" on public.expense_splits for all to authenticated using (exists (select 1 from public.expenses e join public.groups g on g.id = e.group_id where e.id = expense_id and g.owner_id = auth.uid())) with check (exists (select 1 from public.expenses e join public.groups g on g.id = e.group_id where e.id = expense_id and g.owner_id = auth.uid()));
create policy "Owners manage payments" on public.payments for all to authenticated using (exists (select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid())) with check (exists (select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid()));
