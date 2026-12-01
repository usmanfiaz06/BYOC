-- BYOC email system: contacts, invite requests, gatherings attended, and an outbox
-- of emails waiting to be sent. Everything is server-only: RLS is on with no
-- policies, so only the service role (used by the website's server code) can read
-- or write. The browser never talks to these tables directly.

create extension if not exists pgcrypto;

create table if not exists contacts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  name text,
  linkedin text,
  whatsapp text,
  city text,
  source text,                                   -- join, waitlist, newsletter, import, poster…
  status text not null default 'subscribed'
    check (status in ('subscribed', 'unsubscribed', 'bounced', 'complained')),
  on_waitlist boolean not null default false,
  member boolean not null default false,         -- approved / invited
  tags text[] not null default '{}',
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists contacts_city_idx on contacts (lower(city));
create index if not exists contacts_status_idx on contacts (status);

create table if not exists applications (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references contacts(id) on delete cascade,
  meet text,
  building text,
  give text,
  city text,
  heard_from text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists applications_status_idx on applications (status, created_at desc);
create index if not exists applications_contact_idx on applications (contact_id);

create table if not exists attendance (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references contacts(id) on delete cascade,
  city text not null,
  gathered_on date not null,
  created_at timestamptz not null default now(),
  unique (contact_id, city, gathered_on)
);

create table if not exists broadcasts (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  body text not null,                             -- simple markdown-ish text
  segment jsonb not null default '{}'::jsonb,     -- { city?, audience? }
  recipients int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists outbox (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references contacts(id) on delete cascade,
  template text not null,
  data jsonb not null default '{}'::jsonb,
  broadcast_id uuid references broadcasts(id) on delete set null,
  send_after timestamptz not null default now(),
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts int not null default 0,
  error text,
  provider_id text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  -- one copy of each automatic email per person (broadcasts are keyed by broadcast_id)
  dedupe_key text unique
);
create index if not exists outbox_due_idx on outbox (status, send_after);
create index if not exists outbox_contact_idx on outbox (contact_id);
create index if not exists outbox_broadcast_idx on outbox (broadcast_id);

-- Atomically claim a batch of due emails so two cron runs never send the same one.
create or replace function claim_outbox(batch int)
returns setof outbox
language sql
security definer
set search_path = public
as $$
  update outbox o set status = 'sending', attempts = o.attempts + 1
  where o.id in (
    select id from outbox
    where status = 'queued' and send_after <= now()
    order by send_after
    limit batch
    for update skip locked
  )
  returning o.*;
$$;
revoke all on function claim_outbox(int) from public, anon, authenticated;
grant execute on function claim_outbox(int) to service_role;

alter table contacts enable row level security;
alter table applications enable row level security;
alter table attendance enable row level security;
alter table broadcasts enable row level security;
alter table outbox enable row level security;
