-- COMRADE MKT suspended-account appeal workflow
create table if not exists public.suspension_appeals (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 explanation text not null check (char_length(trim(explanation)) between 10 and 2000),
 supporting_information text,
 status text not null default 'pending' check (status in ('pending','reviewing','approved','declined')),
 admin_response text,
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id)
);
create index if not exists suspension_appeals_status_created_idx on public.suspension_appeals(status,created_at desc);
create unique index if not exists suspension_appeals_one_open_per_user_idx on public.suspension_appeals(user_id) where status in ('pending','reviewing');
alter table public.suspension_appeals enable row level security;
grant select,insert on public.suspension_appeals to authenticated;
grant update on public.suspension_appeals to authenticated;
drop policy if exists "Members submit own suspension appeals" on public.suspension_appeals;
create policy "Members submit own suspension appeals" on public.suspension_appeals for insert to authenticated with check (auth.uid()=user_id);
drop policy if exists "Members read own suspension appeals" on public.suspension_appeals;
create policy "Members read own suspension appeals" on public.suspension_appeals for select to authenticated using (auth.uid()=user_id or exists(select 1 from public.admin_users a where a.id=auth.uid()));
drop policy if exists "Admins review suspension appeals" on public.suspension_appeals;
create policy "Admins review suspension appeals" on public.suspension_appeals for update to authenticated using (exists(select 1 from public.admin_users a where a.id=auth.uid())) with check (exists(select 1 from public.admin_users a where a.id=auth.uid()));

-- Prevent a suspended member from bypassing the interface and publishing listings.
create or replace function public.prevent_suspended_member_listing()
returns trigger
language plpgsql
set search_path = public
as $$
begin
 if exists(select 1 from public.profiles p where p.id=NEW.seller_id and p.is_suspended=true) then
  raise exception 'Your COMRADE MKT account is suspended. Submit an account review request before listing items.';
 end if;
 return NEW;
end;
$$;
drop trigger if exists block_suspended_member_listings on public.products;
create trigger block_suspended_member_listings
before insert or update of seller_id on public.products
for each row execute function public.prevent_suspended_member_listing();

-- Profile owners may edit their public details, but cannot suspend or reinstate themselves.
create or replace function public.protect_profile_suspension_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
 if (NEW.is_suspended is distinct from OLD.is_suspended
     or NEW.suspension_reason is distinct from OLD.suspension_reason
     or NEW.suspended_at is distinct from OLD.suspended_at
     or NEW.suspended_by is distinct from OLD.suspended_by)
    and not exists(select 1 from public.admin_users a where a.id=auth.uid()) then
  raise exception 'Only a COMRADE MKT administrator can change account suspension status.';
 end if;
 return NEW;
end;
$$;
drop trigger if exists protect_profile_suspension_fields on public.profiles;
create trigger protect_profile_suspension_fields
before update on public.profiles
for each row execute function public.protect_profile_suspension_fields();
