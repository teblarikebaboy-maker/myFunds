create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  name text not null,
  role text not null default 'member' check (role in ('admin', 'member')),
  created_at timestamptz not null default now()
);

create table if not exists public.app_state (
  id text primary key check (id = 'shared'),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.app_state enable row level security;

create or replace function public.current_user_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function public.current_user_is_admin() from public;
grant execute on function public.current_user_is_admin() to authenticated;

drop policy if exists "Users can read their own profile or admins can read all" on public.profiles;
create policy "Users can read their own profile or admins can read all"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.current_user_is_admin()));

drop policy if exists "Admins can update profiles" on public.profiles;
create policy "Admins can update profiles"
  on public.profiles for update to authenticated
  using ((select public.current_user_is_admin()))
  with check ((select public.current_user_is_admin()));

drop policy if exists "Authenticated users can read shared app state" on public.app_state;
create policy "Authenticated users can read shared app state"
  on public.app_state for select to authenticated
  using (true);

drop policy if exists "Admins can insert shared app state" on public.app_state;
create policy "Admins can insert shared app state"
  on public.app_state for insert to authenticated
  with check ((select public.current_user_is_admin()));

drop policy if exists "Admins can update shared app state" on public.app_state;
create policy "Admins can update shared app state"
  on public.app_state for update to authenticated
  using ((select public.current_user_is_admin()))
  with check ((select public.current_user_is_admin()));

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, name)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

insert into public.profiles (id, email, name)
select
  id,
  lower(email),
  coalesce(nullif(trim(raw_user_meta_data ->> 'name'), ''), split_part(email, '@', 1))
from auth.users
where email is not null
on conflict (id) do nothing;

create or replace function public.add_own_savings_contribution(
  p_member_name text,
  p_amount numeric,
  p_date text,
  p_recorded_by text default null,
  p_source text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_email text;
  app_data jsonb;
  matching_members integer;
begin
  if p_member_name is null or trim(p_member_name) = ''
    or p_amount is null or p_amount <= 0 or p_amount::text in ('NaN', 'Infinity', '-Infinity')
    or p_date is null or p_date !~ '^\d{4}-(0[1-9]|1[0-2])-\d{2}$'
    or (p_source is not null and p_source <> 'member profit') then
    raise exception 'Invalid savings contribution.';
  end if;
  begin
    perform p_date::date;
  exception when others then
    raise exception 'Invalid savings contribution date.';
  end;

  select email into profile_email
  from public.profiles
  where id = (select auth.uid()) and role = 'member';
  if profile_email is null then
    raise exception 'A member account is required.';
  end if;

  select data into app_data
  from public.app_state
  where id = 'shared'
  for update;
  if app_data is null then
    raise exception 'Shared app data has not been initialized.';
  end if;

  select count(*) into matching_members
  from jsonb_array_elements(coalesce(app_data -> 'members', '[]'::jsonb)) as member
  where lower(member ->> 'accountEmail') = lower(profile_email)
    and member ->> 'name' = p_member_name;
  if matching_members <> 1 then
    raise exception 'No unique member record is linked to this account.';
  end if;

  update public.app_state
  set data = jsonb_set(
    app_data,
    '{members}',
    (
      select jsonb_agg(
        case
          when lower(member ->> 'accountEmail') = lower(profile_email)
            and member ->> 'name' = p_member_name
          then jsonb_set(
            member,
            '{contributions}',
            coalesce(member -> 'contributions', '[]'::jsonb)
              || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
                'amount', p_amount,
                'date', p_date,
                'recordedBy', p_recorded_by,
                'source', p_source
              ))),
            true
          )
          else member
        end
        order by ordinal
      )
      from jsonb_array_elements(coalesce(app_data -> 'members', '[]'::jsonb))
        with ordinality as entries(member, ordinal)
    ),
    true
  ),
  updated_at = now()
  where id = 'shared';
end;
$$;

revoke all on function public.add_own_savings_contribution(text, numeric, text, text, text) from public;
grant execute on function public.add_own_savings_contribution(text, numeric, text, text, text) to authenticated;

grant select, update on public.profiles to authenticated;
grant select, insert, update on public.app_state to authenticated;

-- After creating the intended first administrator account, run this once:
-- update public.profiles set role = 'admin' where lower(email) = lower('admin@example.com');
