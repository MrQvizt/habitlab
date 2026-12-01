-- Supporters (applied to project "habitlab" as migration "supporters"): a second kind of account.
-- A supporter logs in, follows the people they support through those people's shared-calendar
-- links, sees the progress each person chose to show them, joins their open activities and sends
-- cheers.
--
-- Who can do what:
--   the person (calendar id + secret key, as before): list their supporters, choose what each one
--     sees, remove one, and publish a short progress summary for them;
--   a supporter (logged in, auth.uid()): follow / stop following, read the people they follow —
--     only the parts of the summary that person switched on for them — and join or leave activities.
-- Nothing that existed changes: hl_publish, hl_calendar, hl_join, hl_cheer and the link page work
-- as before, so app versions from before this keep working.

-- What a supporter can be shown. A new supporter starts with none of them.
--   streak  day streak, level, days in        habits  the habits being built and the days they were done
--   move    this week's movement              weight  the change since the start (never the weight itself)
alter table hl.calendars add column if not exists progress jsonb not null default '{}'::jsonb;
alter table hl.calendars add column if not exists progress_at timestamptz;

create table if not exists hl.supporters (
  id bigint generated always as identity primary key,
  calendar_id uuid not null references hl.calendars(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  access text[] not null default '{}' check (access <@ array['streak', 'habits', 'move', 'weight']::text[]),
  created_at timestamptz not null default now(),
  unique (calendar_id, user_id)
);
create index if not exists supporters_user_id_idx on hl.supporters (user_id);
alter table hl.supporters enable row level security;
revoke all on hl.supporters from anon, authenticated;

-- A join made by a supporter belongs to their account, so it shows as theirs on any phone and can be undone.
alter table hl.signups add column if not exists user_id uuid references auth.users(id) on delete set null;
create index if not exists signups_user_id_idx on hl.signups (user_id) where user_id is not null;

-- Keep only the parts of the summary that at least one supporter may see (nothing is stored "just in case").
create or replace function hl.prune_progress(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update hl.calendars c
  set progress = (select coalesce(jsonb_object_agg(x.k, x.v), '{}'::jsonb) from jsonb_each(c.progress) as x(k, v)
                  where exists (select 1 from hl.supporters s where s.calendar_id = c.id and x.k = any(s.access)))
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
  where x.k in ('streak', 'habits', 'move', 'weight') and jsonb_typeof(x.v) = 'object'
    and exists (select 1 from hl.supporters s where s.calendar_id = p_id and x.k = any(s.access));
  update hl.calendars set progress = clean, progress_at = now()
  where id = p_id and key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if not found then raise exception 'not allowed'; end if;
end $$;

-- Who supports you, and what each of them sees.
create or replace function public.hl_supporters(p_id uuid, p_key text)
returns jsonb language sql security definer set search_path = '' stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'access', to_jsonb(s.access), 'at', s.created_at) order by s.created_at, s.id), '[]'::jsonb)
  from hl.supporters s join hl.calendars c on c.id = s.calendar_id
  where c.id = p_id and c.key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
$$;

-- Choose what one supporter sees.
create or replace function public.hl_set_supporter(p_id uuid, p_key text, p_supporter bigint, p_access text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  a text[] := coalesce(p_access, '{}');
begin
  if not (a <@ array['streak', 'habits', 'move', 'weight']::text[]) then raise exception 'bad access'; end if;
  update hl.supporters s set access = (select coalesce(array_agg(distinct v order by v), '{}') from unnest(a) as v)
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

-- Start supporting the person whose link this is. Nothing of theirs is visible until they choose.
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
    insert into hl.supporters (calendar_id, user_id, name) values (p_id, uid, n)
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

-- The people you support: what each has chosen to show you, and their open activities.
create or replace function public.hl_following()
returns jsonb language plpgsql security definer set search_path = '' stable as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Log in first' using errcode = '28000'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'me', s.name, 'since', s.created_at, 'access', to_jsonb(s.access),
      'progress', (select coalesce(jsonb_object_agg(x.k, x.v), '{}'::jsonb) from jsonb_each(c.progress) as x(k, v) where x.k = any(s.access)),
      'progress_at', case when cardinality(s.access) > 0 then c.progress_at end,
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
revoke all on function public.hl_publish_progress(uuid, text, jsonb), public.hl_supporters(uuid, text), public.hl_set_supporter(uuid, text, bigint, text[]), public.hl_remove_supporter(uuid, text, bigint) from public;
grant execute on function public.hl_publish_progress(uuid, text, jsonb), public.hl_supporters(uuid, text), public.hl_set_supporter(uuid, text, bigint, text[]), public.hl_remove_supporter(uuid, text, bigint) to anon, authenticated;
revoke all on function public.hl_follow(uuid, text), public.hl_unfollow(uuid), public.hl_following(), public.hl_join_me(uuid, text), public.hl_leave(uuid, text) from public, anon;
grant execute on function public.hl_follow(uuid, text), public.hl_unfollow(uuid), public.hl_following(), public.hl_join_me(uuid, text), public.hl_leave(uuid, text) to authenticated;

-- The API learns about new functions when its schema cache reloads (Supabase does this after DDL; asking is harmless).
notify pgrst, 'reload schema';
