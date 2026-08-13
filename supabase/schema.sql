-- Run this script in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- It is safe to run on the existing database: it upgrades creator-only groups
-- to join-code groups and replaces the access rules with member-based rules.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  join_code text not null default ('SS-' || upper(substring(md5(random()::text || clock_timestamp()::text) from 1 for 8))),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Existing groups receive a Group ID when this migration runs.
alter table public.groups add column if not exists join_code text;
update public.groups set join_code = 'SS-' || upper(substring(replace(id::text, '-', '') from 1 for 8)) where join_code is null or trim(join_code) = '';
alter table public.groups alter column join_code set default ('SS-' || upper(substring(md5(random()::text || clock_timestamp()::text) from 1 for 8)));
alter table public.groups alter column join_code set not null;
create unique index if not exists groups_join_code_key on public.groups (join_code);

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
create unique index if not exists group_members_one_profile_per_group_idx on public.group_members (group_id, profile_id) where profile_id is not null;

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.payments enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.groups, public.group_members, public.expenses, public.expense_splits, public.payments to authenticated;

-- This security-definer helper lets policies check membership without recursion.
create or replace function public.is_group_member(target_group_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = target_group_id and profile_id = auth.uid());
$$;

-- Users join groups only through this function after supplying the Group ID.
create or replace function public.join_group_by_code(p_join_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare target_group_id uuid; profile_name text;
begin
  select id into target_group_id from public.groups where upper(join_code) = upper(trim(p_join_code));
  if target_group_id is null then raise exception 'No group matches that Group ID.'; end if;
  if exists (select 1 from public.group_members where group_id = target_group_id and profile_id = auth.uid()) then return target_group_id; end if;
  select name into profile_name from public.profiles where id = auth.uid();
  if profile_name is null then raise exception 'Your profile could not be found. Please sign in again.'; end if;
  -- If the creator already added a guest with the same name, attach this
  -- account to that guest record so its prior expenses and dues are retained.
  update public.group_members set profile_id = auth.uid()
  where id = (
    select id from public.group_members
    where group_id = target_group_id and profile_id is null and lower(trim(name)) = lower(trim(profile_name))
    order by created_at limit 1
  );
  if not found then
    insert into public.group_members (group_id, name, profile_id) values (target_group_id, profile_name, auth.uid());
  end if;
  return target_group_id;
end;
$$;

revoke all on function public.is_group_member(uuid) from public;
revoke all on function public.join_group_by_code(text) from public;
grant execute on function public.is_group_member(uuid), public.join_group_by_code(text) to authenticated;

-- Remove the prior creator-only policies, then create membership-based policies.
drop policy if exists "Users manage their own profile" on public.profiles;
drop policy if exists "Owners manage their groups" on public.groups;
drop policy if exists "Owners manage group members" on public.group_members;
drop policy if exists "Owners manage expenses" on public.expenses;
drop policy if exists "Owners manage splits" on public.expense_splits;
drop policy if exists "Owners manage payments" on public.payments;
drop policy if exists "Group members can view groups" on public.groups;
drop policy if exists "Owners create groups" on public.groups;
drop policy if exists "Owners update groups" on public.groups;
drop policy if exists "Owners delete groups" on public.groups;
drop policy if exists "Members can view group members" on public.group_members;
drop policy if exists "Owners add group members" on public.group_members;
drop policy if exists "Owners update group members" on public.group_members;
drop policy if exists "Owners delete group members" on public.group_members;
drop policy if exists "Members can view expenses" on public.expenses;
drop policy if exists "Members add expenses" on public.expenses;
drop policy if exists "Members edit expenses" on public.expenses;
drop policy if exists "Members delete expenses" on public.expenses;
drop policy if exists "Members can view splits" on public.expense_splits;
drop policy if exists "Members add splits" on public.expense_splits;
drop policy if exists "Members edit splits" on public.expense_splits;
drop policy if exists "Members delete splits" on public.expense_splits;
drop policy if exists "Members can view payments" on public.payments;
drop policy if exists "Members add payments" on public.payments;
drop policy if exists "Members edit payments" on public.payments;
drop policy if exists "Members delete payments" on public.payments;

create policy "Users manage their own profile" on public.profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "Group members can view groups" on public.groups for select to authenticated using (owner_id = auth.uid() or public.is_group_member(id));
create policy "Owners create groups" on public.groups for insert to authenticated with check (owner_id = auth.uid());
create policy "Owners update groups" on public.groups for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "Owners delete groups" on public.groups for delete to authenticated using (owner_id = auth.uid());

create policy "Members can view group members" on public.group_members for select to authenticated using (public.is_group_member(group_id));
create policy "Owners add group members" on public.group_members for insert to authenticated with check (exists (select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid()));
create policy "Owners update group members" on public.group_members for update to authenticated using (exists (select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid())) with check (exists (select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid()));
create policy "Owners delete group members" on public.group_members for delete to authenticated using (exists (select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid()));

create policy "Members can view expenses" on public.expenses for select to authenticated using (public.is_group_member(group_id));
create policy "Members add expenses" on public.expenses for insert to authenticated with check (public.is_group_member(group_id));
create policy "Members edit expenses" on public.expenses for update to authenticated using (public.is_group_member(group_id)) with check (public.is_group_member(group_id));
create policy "Members delete expenses" on public.expenses for delete to authenticated using (public.is_group_member(group_id));

create policy "Members can view splits" on public.expense_splits for select to authenticated using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_group_member(e.group_id)));
create policy "Members add splits" on public.expense_splits for insert to authenticated with check (exists (select 1 from public.expenses e where e.id = expense_id and public.is_group_member(e.group_id)));
create policy "Members edit splits" on public.expense_splits for update to authenticated using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_group_member(e.group_id))) with check (exists (select 1 from public.expenses e where e.id = expense_id and public.is_group_member(e.group_id)));
create policy "Members delete splits" on public.expense_splits for delete to authenticated using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_group_member(e.group_id)));

create policy "Members can view payments" on public.payments for select to authenticated using (public.is_group_member(group_id));
create policy "Members add payments" on public.payments for insert to authenticated with check (public.is_group_member(group_id));
create policy "Members edit payments" on public.payments for update to authenticated using (public.is_group_member(group_id)) with check (public.is_group_member(group_id));
create policy "Members delete payments" on public.payments for delete to authenticated using (public.is_group_member(group_id));
