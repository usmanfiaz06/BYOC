-- Introductions: match what one member wants ("who would you like to meet") with
-- what another offers ("what could you help with" + "what are you building").
-- Full-text search in Postgres, indexed; no data leaves the database.

alter table applications
  add column if not exists seek_tsv tsvector
    generated always as (to_tsvector('english', coalesce(meet, ''))) stored,
  add column if not exists offer_tsv tsvector
    generated always as (to_tsvector('english', coalesce(give, '') || ' ' || coalesce(building, ''))) stored;
create index if not exists applications_seek_idx on applications using gin (seek_tsv);
create index if not exists applications_offer_idx on applications using gin (offer_tsv);

create table if not exists introductions (
  id uuid primary key default gen_random_uuid(),
  a_contact uuid not null references contacts(id) on delete cascade,   -- the person looking
  b_contact uuid not null references contacts(id) on delete cascade,   -- the person who can help
  score real not null default 0,
  reason text,
  mutual boolean not null default false,
  same_city boolean not null default false,
  status text not null default 'suggested'
    check (status in ('suggested', 'asked', 'introduced', 'declined', 'dismissed')),
  a_token uuid not null default gen_random_uuid() unique,
  b_token uuid not null default gen_random_uuid() unique,
  a_yes boolean,
  b_yes boolean,
  created_at timestamptz not null default now(),
  asked_at timestamptz,
  introduced_at timestamptz,
  check (a_contact <> b_contact)
);
-- One introduction per pair, whichever way round.
create unique index if not exists introductions_pair_idx
  on introductions (least(a_contact, b_contact), greatest(a_contact, b_contact));
create index if not exists introductions_status_idx on introductions (status, score desc);
create index if not exists introductions_b_idx on introductions (b_contact);
alter table introductions enable row level security;

-- "a & b & c" → "a | b | c", so any shared word counts, ranked by how many and how close.
create or replace function any_words(t text)
returns tsquery language sql immutable as $$
  select nullif(replace(plainto_tsquery('english', coalesce(t, ''))::text, ' & ', ' | '), '')::tsquery;
$$;

-- Find new introductions among approved members and store them as suggestions.
-- Each person gets at most `per_person` suggestions per run. Returns how many were added.
create or replace function suggest_matches(per_person int default 3, min_score real default 0.05)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare added int;
begin
  with members as (
    select distinct on (a.contact_id) a.contact_id, a.city, a.meet, a.give, a.building, a.seek_tsv, a.offer_tsv
    from applications a join contacts c on c.id = a.contact_id
    where a.status = 'approved' and c.status = 'subscribed'
    order by a.contact_id, a.created_at desc
  ),
  q as (
    select *, any_words(meet) as seek_q, any_words(coalesce(give, '') || ' ' || coalesce(building, '')) as offer_q from members
  ),
  pairs as (
    select
      a.contact_id as a_contact,
      b.contact_id as b_contact,
      ts_rank_cd(b.offer_tsv, a.seek_q, 32) as fit,
      case when a.offer_q is not null and b.seek_tsv @@ a.offer_q then ts_rank_cd(b.seek_tsv, a.offer_q, 32) else 0 end as back,
      coalesce(lower(a.city) = lower(b.city), false) as same_city,
      ts_headline('english', coalesce(b.give, '') || ' ' || coalesce(b.building, ''), a.seek_q,
        'MaxFragments=1, MaxWords=14, MinWords=5, StartSel=«, StopSel=»') as reason
    from q a
    join q b on b.contact_id <> a.contact_id and a.seek_q is not null and b.offer_tsv @@ a.seek_q
    where not exists (
      select 1 from introductions i
      where least(i.a_contact, i.b_contact) = least(a.contact_id, b.contact_id)
        and greatest(i.a_contact, i.b_contact) = greatest(a.contact_id, b.contact_id)
    )
  ),
  scored as (
    select *, fit + 0.5 * back + case when same_city then 0.15 else 0 end as score,
           row_number() over (partition by a_contact order by fit + 0.5 * back + case when same_city then 0.15 else 0 end desc) as rn
    from pairs
  ),
  ins as (
    insert into introductions (a_contact, b_contact, score, reason, mutual, same_city)
    select a_contact, b_contact, score, reason, back > 0, same_city
    from scored where rn <= per_person and score >= min_score
    on conflict do nothing
    returning 1
  )
  select count(*) into added from ins;
  return added;
end;
$$;
revoke all on function suggest_matches(int, real) from public, anon, authenticated;
grant execute on function suggest_matches(int, real) to service_role;
revoke all on function any_words(text) from public, anon, authenticated;
grant execute on function any_words(text) to service_role;
