-- COMRADE MKT phone push notifications
-- Run this migration in the Supabase SQL Editor after setting up the Edge Function secrets.
create extension if not exists pg_net;
create extension if not exists supabase_vault with schema vault;

create table if not exists public.marketplace_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists marketplace_push_subscriptions_user_id_idx
  on public.marketplace_push_subscriptions(user_id);
alter table public.marketplace_push_subscriptions enable row level security;
drop policy if exists "Users manage their own push subscriptions" on public.marketplace_push_subscriptions;
create policy "Users manage their own push subscriptions"
  on public.marketplace_push_subscriptions for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
grant select, insert, update, delete on public.marketplace_push_subscriptions to authenticated;

-- Store the webhook secret in Supabase Vault. Replace the placeholder with the
-- exact same value configured as COMRADE_PUSH_WEBHOOK_SECRET for the Edge Function.
-- select vault.create_secret('REPLACE_WITH_A_LONG_RANDOM_SECRET','comrade_push_webhook_secret');

create or replace function public.dispatch_marketplace_push()
returns trigger
language plpgsql
security definer
set search_path = public, vault, net
as $$
declare
  webhook_secret text;
begin
  select decrypted_secret into webhook_secret
  from vault.decrypted_secrets
  where name = 'comrade_push_webhook_secret'
  limit 1;

  if webhook_secret is null or webhook_secret = '' then
    raise warning 'COMRADE MKT push webhook secret is not configured in Vault';
    return new;
  end if;

  perform net.http_post(
    url := 'https://kmkfexumqgutclcsqlja.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-webhook-secret', webhook_secret
    ),
    body := jsonb_build_object('record', to_jsonb(new))
  );
  return new;
end;
$$;

drop trigger if exists marketplace_notification_push on public.marketplace_notifications;
create trigger marketplace_notification_push
after insert on public.marketplace_notifications
for each row execute function public.dispatch_marketplace_push();

-- Realtime stays enabled for the in-app notification centre; this trigger adds
-- operating-system notifications without changing existing notification rows.
