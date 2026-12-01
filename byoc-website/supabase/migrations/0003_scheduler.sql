-- Check the email queue every 5 minutes using Supabase's built-in scheduler
-- (free plan), so scheduled sends and follow-ups go out on time.
-- Before running: replace PASTE_CRON_SECRET with the same CRON_SECRET you set in Vercel.
-- Run once in Supabase → SQL Editor.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('PASTE_CRON_SECRET', 'byoc_cron_secret');

select cron.schedule(
  'byoc-send-email',
  '*/5 * * * *',
  $$
  select net.http_get(
    url := 'https://www.byoc.global/api/cron/outbox',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'byoc_cron_secret'))
  );
  $$
);
