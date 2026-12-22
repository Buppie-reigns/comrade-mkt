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
