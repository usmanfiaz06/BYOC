-- Nothing gets lost: an email claimed by a send that crashed or timed out is
-- picked up again after 10 minutes.
alter table outbox add column if not exists claimed_at timestamptz;

drop function if exists claim_outbox(int);

-- Personal emails (confirmations, invitations) always go before bulk sends, and bulk
-- can be held back (include_bulk = false) when sending health needs protecting.
create or replace function claim_outbox(batch int, include_bulk boolean default true)
returns setof outbox
language sql
security definer
set search_path = public
as $$
  update outbox o set status = 'sending', attempts = o.attempts + 1, claimed_at = now()
  where o.id in (
    select id from outbox
    where ((status = 'queued' and send_after <= now())
       or (status = 'sending' and claimed_at < now() - interval '10 minutes' and attempts < 4))
      and (include_bulk or broadcast_id is null)
    order by (broadcast_id is not null), send_after
    limit batch
    for update skip locked
  )
  returning o.*;
$$;
revoke all on function claim_outbox(int, boolean) from public, anon, authenticated;
grant execute on function claim_outbox(int, boolean) to service_role;

-- Sending health over the last 24 hours, used to pause bulk sends automatically
-- before Amazon or inbox providers would start blocking.
create or replace function sending_health()
returns table (sent_24h bigint, bounced_24h bigint, complained_24h bigint)
language sql
security definer
set search_path = public
as $$
  select
    (select count(*) from outbox where status = 'sent' and sent_at > now() - interval '24 hours'),
    (select count(*) from contacts where status = 'bounced' and updated_at > now() - interval '24 hours'),
    (select count(*) from contacts where status = 'complained' and updated_at > now() - interval '24 hours');
$$;
revoke all on function sending_health() from public, anon, authenticated;
grant execute on function sending_health() to service_role;
create index if not exists outbox_sent_at_idx on outbox (sent_at) where status = 'sent';

-- Campaign progress for the admin (sent / waiting / failed per broadcast).
create or replace function broadcast_stats()
returns table (broadcast_id uuid, sent bigint, waiting bigint, failed bigint, skipped bigint)
language sql
security definer
set search_path = public
as $$
  select broadcast_id,
         count(*) filter (where status = 'sent'),
         count(*) filter (where status in ('queued', 'sending')),
         count(*) filter (where status = 'failed'),
         count(*) filter (where status = 'skipped')
  from outbox where broadcast_id is not null group by broadcast_id;
$$;
revoke all on function broadcast_stats() from public, anon, authenticated;
grant execute on function broadcast_stats() to service_role;
