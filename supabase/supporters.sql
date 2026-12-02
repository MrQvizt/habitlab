-- Supporters (applied to project "habitlab" as migrations "supporters", "supporter_defaults",
-- "supporter_rings", "accounts_only", "supporter_default_start" and "cheer_reactions"): a second
-- kind of account.
-- A supporter logs in, follows the people they support through those people's shared-calendar
-- links, sees the progress each person chose to show them, joins their open activities and sends
-- cheers.
--
-- Who can do what:
--   the person (calendar id + secret key, as before): list their supporters, choose what each one
--     sees, remove one, publish a short progress summary for them, and react to a cheer;
--   a supporter (logged in, auth.uid()): follow / stop following, read the people they follow —
--     only the parts of the summary that person switched on for them — join or leave activities,
--     send a cheer, and see their own cheers with the person's reaction.
-- The person's own functions from before (hl_publish, hl_signups, hl_unpublish) and hl_calendar,
-- which the link page reads, are unchanged, and hl_cheers only says more (each cheer's reaction),
-- so app versions from before this keep working.
-- Joining and cheering with just a first name (hl_join, hl_cheer) is closed at the end of this file:
-- the link page now asks for a supporter's account, and hl_join_me / hl_cheer_me take their place.
--
-- This file is the whole of it as it stands, and is safe to run again: on a database that already
-- has an earlier version it only adds what is missing.

-- What a supporter can be shown — the one list everything below checks against.
--   streak  day streak, level, days in        habits  the habits the person shares and the days they were done
--   move    this week's movement              rings   this week's health rings, as percentages
--   weight  the change since the start (never the weight itself)
-- The person sets a default: what a new supporter starts with (nothing, until they choose). Each
-- supporter then has a list of their own — a copy of the default from the moment they join — which
-- the person changes for them alone. Changing the default later doesn't change anyone's list.
create or replace function hl.parts()
returns text[] language sql immutable set search_path = '' as $$
  select array['streak', 'habits', 'move', 'rings', 'weight']::text[];
$$;
revoke all on function hl.parts() from public, anon, authenticated;

alter table hl.calendars add column if not exists progress jsonb not null default '{}'::jsonb;
alter table hl.calendars add column if not exists progress_at timestamptz;
alter table hl.calendars add column if not exists default_access text[] not null default '{}';

create table if not exists hl.supporters (
  id bigint generated always as identity primary key,
  calendar_id uuid not null references hl.calendars(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  access text[], -- their own list: the person's default when they joined, then whatever the person chose for them
  created_at timestamptz not null default now(),
  unique (calendar_id, user_id)
);
-- Only known parts, in a default and in a supporter's own list (replaced when the list of parts grows).
alter table hl.calendars drop constraint if exists calendars_default_access_check;
alter table hl.calendars add constraint calendars_default_access_check check (default_access <@ hl.parts());
alter table hl.supporters drop constraint if exists supporters_access_check;
alter table hl.supporters add constraint supporters_access_check check (access <@ hl.parts());
-- From earlier versions: the column had a default of its own (the first), and for a while a supporter
-- "on the default" had no list at all (null). Those get the default as it is now, as their own list.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'hl' and table_name = 'supporters' and column_name = 'access' and is_nullable = 'NO') then
    alter table hl.supporters alter column access drop not null;
    alter table hl.supporters alter column access drop default;
  end if;
end $$;
update hl.supporters s set access = c.default_access from hl.calendars c where c.id = s.calendar_id and s.access is null;
create index if not exists supporters_user_id_idx on hl.supporters (user_id);
alter table hl.supporters enable row level security;
revoke all on hl.supporters from anon, authenticated;

-- A join made by a supporter belongs to their account, so it shows as theirs on any phone and can be undone.
alter table hl.signups add column if not exists user_id uuid references auth.users(id) on delete set null;
create index if not exists signups_user_id_idx on hl.signups (user_id) where user_id is not null;

-- Reactions (migration "cheer_reactions"): the person answers a cheer with one small sign — a thumbs
-- up, a heart, a rocket … — and the supporter who sent it sees that next to their message. Not a
-- reply: one of this list, or nothing.
--   up 👍   heart ❤️   rocket 🚀   star ⭐   strong 💪   thanks 🙏
create or replace function hl.reactions()
returns text[] language sql immutable set search_path = '' as $$
  select array['up', 'heart', 'rocket', 'star', 'strong', 'thanks']::text[];
$$;
revoke all on function hl.reactions() from public, anon, authenticated;

-- A cheer belongs to the account that sent it, so that account (and nobody else) can be shown the reaction.
alter table hl.cheers add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table hl.cheers add column if not exists reaction text;
alter table hl.cheers add column if not exists reacted_at timestamptz;
alter table hl.cheers drop constraint if exists cheers_reaction_check;
alter table hl.cheers add constraint cheers_reaction_check check (reaction is null or reaction = any (hl.reactions()));
create index if not exists cheers_user_id_idx on hl.cheers (user_id) where user_id is not null;
-- Cheers from before this have no account on them. They get one only where it is certain whose they
-- are: exactly one supporter of that person had that name, and had joined before the cheer was sent.
-- Cheers from the time a first name was enough stay as they are (a reaction would reach nobody).
update hl.cheers ch
set user_id = (select s.user_id from hl.supporters s where s.calendar_id = ch.calendar_id and lower(s.name) = lower(ch.name) and s.created_at <= ch.created_at)
where ch.user_id is null and ch.created_at < timestamptz '2026-12-03'
  and (select count(*) from hl.supporters s where s.calendar_id = ch.calendar_id and lower(s.name) = lower(ch.name) and s.created_at <= ch.created_at) = 1;

-- Keep only the parts of the summary that someone may see: a supporter, or — through the default —
-- whoever joins next, so a new supporter sees it at once. Nothing else is stored.
create or replace function hl.prune_progress(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update hl.calendars c
  set progress = (select coalesce(jsonb_object_agg(x.k, x.v), '{}'::jsonb) from jsonb_each(c.progress) as x(k, v)
                  where x.k = any(c.default_access)
                     or exists (select 1 from hl.supporters s where s.calendar_id = c.id and x.k = any(coalesce(s.access, c.default_access))))
  where c.id = p_id;
$$;
revoke all on function hl.prune_progress(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- The person

-- The person's phone publishes the summary: only the parts someone may see are kept.
create or replace function public.hl_publish_progress(p_id uuid, p_key text, p_progress jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  clean jsonb;
begin
  if p_progress is null or jsonb_typeof(p_progress) <> 'object' or octet_length(p_progress::text) > 4000 then raise exception 'bad progress'; end if;
  select coalesce(jsonb_object_agg(x.k, x.v), '{}'::jsonb) into clean
  from jsonb_each(p_progress) as x(k, v)
  where x.k = any(hl.parts()) and jsonb_typeof(x.v) = 'object'
    and (exists (select 1 from hl.calendars c where c.id = p_id and x.k = any(c.default_access))
      or exists (select 1 from hl.supporters s join hl.calendars c on c.id = s.calendar_id
                 where s.calendar_id = p_id and x.k = any(coalesce(s.access, c.default_access))));
  update hl.calendars set progress = clean, progress_at = now()
  where id = p_id and key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if not found then raise exception 'not allowed'; end if;
end $$;

-- Your cheers, newest first (as before), now each with your reaction and "reach": whether the
-- sender will see a reaction — they sent it from a supporter's account and still support you.
create or replace function public.hl_cheers(p_id uuid, p_key text)
returns jsonb language sql security definer set search_path = '' stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'message', x.message, 'at', x.created_at, 'reaction', x.reaction,
      'reach', exists (select 1 from hl.supporters s where s.calendar_id = x.calendar_id and s.user_id = x.user_id)) order by x.created_at desc), '[]'::jsonb)
  from (select ch.* from hl.cheers ch join hl.calendars c on c.id = ch.calendar_id
        where c.id = p_id and c.key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex')
        order by ch.created_at desc limit 50) x;
$$;

-- React to a cheer you received: one of hl.reactions(), or nothing (null or '') to take it back.
create or replace function public.hl_react(p_id uuid, p_key text, p_cheer bigint, p_reaction text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r text := nullif(btrim(coalesce(p_reaction, '')), '');
begin
  if r is not null and not (r = any (hl.reactions())) then raise exception 'bad reaction'; end if;
  update hl.cheers ch set reaction = r, reacted_at = case when r is null then null else now() end
  where ch.id = p_cheer and ch.calendar_id = p_id
    and exists (select 1 from hl.calendars c where c.id = p_id and c.key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex'));
  if not found then raise exception 'not allowed'; end if;
end $$;

-- Who supports you, and what each of them sees ("own": it differs from your default now).
create or replace function public.hl_supporters(p_id uuid, p_key text)
returns jsonb language sql security definer set search_path = '' stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'access', to_jsonb(coalesce(s.access, c.default_access)), 'own', coalesce(s.access, c.default_access) is distinct from c.default_access, 'at', s.created_at) order by s.created_at, s.id), '[]'::jsonb)
  from hl.supporters s join hl.calendars c on c.id = s.calendar_id
  where c.id = p_id and c.key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
$$;

-- The same list together with your default (null when the key isn't this calendar's).
create or replace function public.hl_supporter_settings(p_id uuid, p_key text)
returns jsonb language sql security definer set search_path = '' stable as $$
  select case when c.id is null then null else jsonb_build_object('default', to_jsonb(c.default_access), 'supporters', public.hl_supporters(p_id, p_key)) end
  from (select 1) one left join hl.calendars c on c.id = p_id and c.key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
$$;

-- What a new supporter starts with. It doesn't change what the people already supporting you see.
create or replace function public.hl_set_default_access(p_id uuid, p_key text, p_access text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  a text[] := coalesce(p_access, '{}');
begin
  if not (a <@ hl.parts()) then raise exception 'bad access'; end if;
  update hl.calendars c set default_access = (select coalesce(array_agg(distinct v order by v), '{}') from unnest(a) as v)
  where c.id = p_id and c.key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if not found then raise exception 'not allowed'; end if;
  perform hl.prune_progress(p_id);
end $$;

-- Choose what one supporter sees — or, with no list at all (null), set it to your default as it is now.
create or replace function public.hl_set_supporter(p_id uuid, p_key text, p_supporter bigint, p_access text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (coalesce(p_access, '{}') <@ hl.parts()) then raise exception 'bad access'; end if;
  update hl.supporters s set access = case when p_access is null then (select c.default_access from hl.calendars c where c.id = p_id)
                                           else (select coalesce(array_agg(distinct v order by v), '{}') from unnest(p_access) as v) end
  where s.id = p_supporter and s.calendar_id = p_id
    and exists (select 1 from hl.calendars c where c.id = p_id and c.key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex'));
  if not found then raise exception 'not allowed'; end if;
  perform hl.prune_progress(p_id);
end $$;

-- Remove a supporter: they stop seeing anything, and their joins go with them.
create or replace function public.hl_remove_supporter(p_id uuid, p_key text, p_supporter bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
begin
  delete from hl.supporters s
  where s.id = p_supporter and s.calendar_id = p_id
    and exists (select 1 from hl.calendars c where c.id = p_id and c.key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex'))
  returning s.user_id into uid;
  if not found then raise exception 'not allowed'; end if;
  delete from hl.signups where calendar_id = p_id and user_id = uid;
  perform hl.prune_progress(p_id);
end $$;

-- ---------------------------------------------------------------------------------------------
-- A supporter (logged in)

-- Start supporting the person whose link this is. You start with what they show a new supporter by
-- default (nothing, until they have chosen); from then on your list is yours, and theirs to change.
create or replace function public.hl_follow(p_id uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  host text;
begin
  if uid is null then raise exception 'Log in first' using errcode = '28000'; end if;
  if char_length(n) < 1 or char_length(n) > 40 then raise exception 'Please enter your name'; end if;
  select c.name into host from hl.calendars c where c.id = p_id;
  if not found then raise exception 'This link isn''t shared any more'; end if;
  if exists (select 1 from hl.supporters where calendar_id = p_id and user_id = uid) then
    update hl.supporters set name = n where calendar_id = p_id and user_id = uid;
  else
    if (select count(*) from hl.supporters where calendar_id = p_id) >= 50 then raise exception 'They have a lot of supporters already'; end if;
    if (select count(*) from hl.supporters where user_id = uid) >= 30 then raise exception 'You support a lot of people already'; end if;
    insert into hl.supporters (calendar_id, user_id, name, access)
    values (p_id, uid, n, (select c.default_access from hl.calendars c where c.id = p_id))
    on conflict (calendar_id, user_id) do update set name = excluded.name; -- two taps at once: still one supporter
  end if;
  return jsonb_build_object('id', p_id, 'name', host);
end $$;

-- Stop supporting someone: your joins on their calendar go too.
create or replace function public.hl_unfollow(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Log in first' using errcode = '28000'; end if;
  delete from hl.supporters where calendar_id = p_id and user_id = uid;
  delete from hl.signups where calendar_id = p_id and user_id = uid;
  perform hl.prune_progress(p_id);
end $$;

-- The people you support: what each has chosen to show you, their open activities, and the last
-- cheers you sent them (yours only), each with their reaction.
create or replace function public.hl_following()
returns jsonb language plpgsql security definer set search_path = '' stable as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Log in first' using errcode = '28000'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'me', s.name, 'since', s.created_at, 'access', to_jsonb(coalesce(s.access, c.default_access)),
      'progress', (select coalesce(jsonb_object_agg(x.k, x.v), '{}'::jsonb) from jsonb_each(c.progress) as x(k, v) where x.k = any(coalesce(s.access, c.default_access))),
      'progress_at', case when cardinality(coalesce(s.access, c.default_access)) > 0 then c.progress_at end,
      'cheers', coalesce((
        select jsonb_agg(jsonb_build_object('id', x.id, 'message', x.message, 'at', x.created_at, 'reaction', x.reaction, 'reacted_at', x.reacted_at) order by x.created_at desc)
        from (select ch.* from hl.cheers ch where ch.calendar_id = c.id and ch.user_id = uid order by ch.created_at desc limit 10) x), '[]'::jsonb),
      'events', coalesce((
        select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'date', e.date, 'time', e.time, 'place', e.place, 'kind', e.kind, 'notes', e.notes, 'dur', e.dur,
          'going', (select count(*) from hl.signups g where g.calendar_id = e.calendar_id and g.event_id = e.id),
          'mine', exists (select 1 from hl.signups g where g.calendar_id = e.calendar_id and g.event_id = e.id and g.user_id = uid)) order by e.date, e.time)
        from hl.events e where e.calendar_id = c.id and e.date >= current_date - 1), '[]'::jsonb)
    ) order by s.created_at, s.id)
    from hl.supporters s join hl.calendars c on c.id = s.calendar_id
    where s.user_id = uid), '[]'::jsonb);
end $$;

-- "I'll join", as yourself: under the name the person knows you by.
create or replace function public.hl_join_me(p_id uuid, p_event text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n text;
begin
  if uid is null then raise exception 'Log in first' using errcode = '28000'; end if;
  select s.name into n from hl.supporters s where s.calendar_id = p_id and s.user_id = uid;
  if not found then raise exception 'You''re not supporting this person any more'; end if;
  if not exists (select 1 from hl.events where calendar_id = p_id and id = p_event and date >= current_date - 1) then raise exception 'This activity is no longer on the calendar'; end if;
  if not exists (select 1 from hl.signups where calendar_id = p_id and event_id = p_event and user_id = uid) then
    -- Joined from the link earlier under the same name: that join becomes yours.
    update hl.signups set user_id = uid
    where id = (select g.id from hl.signups g where g.calendar_id = p_id and g.event_id = p_event and g.user_id is null and lower(g.name) = lower(n) order by g.id limit 1);
    if not found then
      if (select count(*) from hl.signups where calendar_id = p_id and event_id = p_event) >= 100 then raise exception 'This activity is full'; end if;
      insert into hl.signups (calendar_id, event_id, name, user_id) values (p_id, p_event, n, uid);
    end if;
  end if;
  return jsonb_build_object('going', (select count(*) from hl.signups where calendar_id = p_id and event_id = p_event));
end $$;

-- A cheer, as yourself: it lands in their inbox under the name they know you by, and stays yours,
-- so their reaction can be shown to you.
create or replace function public.hl_cheer_me(p_id uuid, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n text;
  m text := btrim(coalesce(p_message, ''));
begin
  if uid is null then raise exception 'Log in first' using errcode = '28000'; end if;
  select s.name into n from hl.supporters s where s.calendar_id = p_id and s.user_id = uid;
  if not found then raise exception 'You''re not supporting this person any more'; end if;
  if char_length(m) < 1 or char_length(m) > 200 then raise exception 'Please write a short message (up to 200 characters)'; end if;
  if (select count(*) from hl.cheers where calendar_id = p_id and created_at > now() - interval '1 day') >= 50 then raise exception 'Lots of cheers today already — try again tomorrow'; end if;
  insert into hl.cheers (calendar_id, name, message, user_id) values (p_id, n, m, uid);
end $$;

-- "Can't make it after all."
create or replace function public.hl_leave(p_id uuid, p_event text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Log in first' using errcode = '28000'; end if;
  delete from hl.signups where calendar_id = p_id and event_id = p_event and user_id = uid;
  return jsonb_build_object('going', (select count(*) from hl.signups where calendar_id = p_id and event_id = p_event));
end $$;

-- The person's functions are reached with their calendar key, logged in or not; a supporter's need a login.
revoke all on function public.hl_publish_progress(uuid, text, jsonb), public.hl_supporters(uuid, text), public.hl_supporter_settings(uuid, text), public.hl_set_default_access(uuid, text, text[]), public.hl_set_supporter(uuid, text, bigint, text[]), public.hl_remove_supporter(uuid, text, bigint), public.hl_react(uuid, text, bigint, text) from public;
grant execute on function public.hl_publish_progress(uuid, text, jsonb), public.hl_supporters(uuid, text), public.hl_supporter_settings(uuid, text), public.hl_set_default_access(uuid, text, text[]), public.hl_set_supporter(uuid, text, bigint, text[]), public.hl_remove_supporter(uuid, text, bigint), public.hl_react(uuid, text, bigint, text) to anon, authenticated;
revoke all on function public.hl_follow(uuid, text), public.hl_unfollow(uuid), public.hl_following(), public.hl_join_me(uuid, text), public.hl_leave(uuid, text), public.hl_cheer_me(uuid, text) from public, anon;
grant execute on function public.hl_follow(uuid, text), public.hl_unfollow(uuid), public.hl_following(), public.hl_join_me(uuid, text), public.hl_leave(uuid, text), public.hl_cheer_me(uuid, text) to authenticated;

-- Joining and cheering need a supporter's account (migration "accounts_only", applied once the app
-- that asks for one was live): the two functions from when a first name was enough are closed.
-- Joins and cheers made that way stay where they are.
revoke all on function public.hl_join(uuid, text, text), public.hl_cheer(uuid, text, text) from public, anon, authenticated;

-- The API learns about new functions when its schema cache reloads (Supabase does this after DDL; asking is harmless).
notify pgrst, 'reload schema';
