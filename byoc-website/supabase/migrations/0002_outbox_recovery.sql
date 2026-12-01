-- Nothing gets lost: an email claimed by a send that crashed or timed out is
-- picked up again after 10 minutes.
alter table outbox add column if not exists claimed_at timestamptz;

create or replace function claim_outbox(batch int)
returns setof outbox
language sql
security definer
set search_path = public
as $$
  update outbox o set status = 'sending', attempts = o.attempts + 1, claimed_at = now()
  where o.id in (
    select id from outbox
    where (status = 'queued' and send_after <= now())
       or (status = 'sending' and claimed_at < now() - interval '10 minutes' and attempts < 4)
    order by send_after
    limit batch
    for update skip locked
  )
  returning o.*;
$$;
revoke all on function claim_outbox(int) from public, anon, authenticated;
grant execute on function claim_outbox(int) to service_role;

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

-- Remove the QA row left by setup testing.
delete from contacts where email = 'qa-test@byoc.global';
