-- Supporters, on the database side: who can see and do what (supabase/supporters.sql).
-- Runs against a scratch Postgres that has the app's SQL loaded (tools/sql-tests.sh sets one up).
-- Every check raises on failure; the last line printed is "supporters sql ok".
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = warning;
\o /dev/null

insert into auth.users (id) values
  ('00000000-0000-4000-8000-00000000000a'), ('00000000-0000-4000-8000-00000000000b'), ('00000000-0000-4000-8000-00000000000c');

create function pg_temp.as_anon() returns void language sql as $$
  select set_config('role', 'anon', false), set_config('request.jwt.claim.sub', '', false);
$$;
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('role', 'authenticated', false), set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000' || u, false);
$$;
create function pg_temp.as_admin() returns void language sql as $$
  select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false);
$$;
-- Does this statement fail? (returns the error message, or null when it ran)
create function pg_temp.fails(q text) returns text language plpgsql as $$
begin
  execute q;
  return null;
exception when others then
  return sqlerrm;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

\set cal '''11111111-1111-4111-8111-111111111111'''
\set key '''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'''
\set full '''{"streak":{"days":12,"level":5},"habits":{"list":[{"title":"Walk after dinner"}]},"move":{"minutes":95},"weight":{"change":-2.3},"secret":{"x":1},"note":"text"}'''

-- The person shares their calendar (as before, no login).
select pg_temp.as_anon();
select public.hl_publish(:cal, :key, 'Alex', jsonb_build_array(jsonb_build_object('id', 'ev1', 'title', 'Walk with friends', 'date', current_date + 1, 'time', '18:00')));

do $$ begin
  -- Without a login: nothing a supporter can do.
  assert pg_temp.fails($q$select public.hl_following()$q$) ~ 'permission denied', 'anon must not list the people they support';
  assert pg_temp.fails($q$select public.hl_follow('11111111-1111-4111-8111-111111111111', 'Mallory')$q$) ~ 'permission denied', 'anon must not follow';
  assert pg_temp.fails($q$select public.hl_join_me('11111111-1111-4111-8111-111111111111', 'ev1')$q$) ~ 'permission denied', 'anon must not join as a supporter';
  assert pg_temp.fails($q$select * from hl.supporters$q$) ~ 'permission denied', 'tables stay locked';
  -- A summary published while nobody may see anything isn't kept.
  perform public.hl_publish_progress('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{"streak":{"days":12},"weight":{"change":-2.3}}');
end $$;
select pg_temp.as_admin();
do $$ begin
  assert (select progress = '{}'::jsonb from hl.calendars where id = '11111111-1111-4111-8111-111111111111'), 'nothing is stored while no supporter may see it';
end $$;

-- Sam (a) and Bea (b) follow.
select pg_temp.as_user('a');
do $$ declare r jsonb; begin
  assert pg_temp.fails($q$select * from hl.supporters$q$) ~ 'permission denied', 'tables stay locked for logged-in people too';
  assert pg_temp.fails($q$select hl.prune_progress('11111111-1111-4111-8111-111111111111')$q$) ~ 'permission denied', 'the private schema is out of reach';
  assert pg_temp.fails($q$select public.hl_follow('22222222-2222-4222-8222-222222222222', 'Sam')$q$) ~ 'shared any more', 'an unknown link';
  assert pg_temp.fails($q$select public.hl_follow('11111111-1111-4111-8111-111111111111', '   ')$q$) ~ 'name', 'a name is needed';
  r := public.hl_follow('11111111-1111-4111-8111-111111111111', '  Sam   Lee ');
  assert r->>'name' = 'Alex', 'follow says whose link it is';
  perform public.hl_follow('11111111-1111-4111-8111-111111111111', 'Sam'); -- again: same person, new name
  r := public.hl_following();
  assert jsonb_array_length(r) = 1 and r->0->>'name' = 'Alex' and r->0->>'me' = 'Sam', 'one person followed, once: ' || r::text;
  assert r->0->'progress' = '{}'::jsonb and r->0->'access' = '[]'::jsonb and r->0->'progress_at' = 'null'::jsonb, 'a new supporter sees no progress: ' || r::text;
  assert jsonb_array_length(r->0->'events') = 1 and (r->0->'events'->0->>'mine')::boolean = false, 'but sees the open activities';
end $$;
select pg_temp.as_user('b');
select public.hl_follow(:cal, 'Bea');

-- The person sees who supports them — only with their key.
select pg_temp.as_anon();
do $$ declare list jsonb; sam bigint; bea bigint; begin
  assert public.hl_supporters('11111111-1111-4111-8111-111111111111', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') = '[]'::jsonb, 'a wrong key lists nobody';
  list := public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert jsonb_array_length(list) = 2 and list->0->>'name' = 'Sam' and list->1->>'name' = 'Bea', 'both supporters listed: ' || list::text;
  sam := (list->0->>'id')::bigint;
  bea := (list->1->>'id')::bigint;
  assert pg_temp.fails(format($q$select public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', %s, array['weight'])$q$, sam)) ~ 'not allowed', 'a wrong key can''t give access';
  assert pg_temp.fails(format($q$select public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', %s, array['diary'])$q$, sam)) ~ 'bad access', 'only the four known things can be shared';
  assert pg_temp.fails(format($q$select public.hl_remove_supporter('11111111-1111-4111-8111-111111111111', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', %s)$q$, sam)) ~ 'not allowed', 'a wrong key can''t remove anyone';
  assert pg_temp.fails($q$select public.hl_publish_progress('11111111-1111-4111-8111-111111111111', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '{}')$q$) ~ 'not allowed', 'a wrong key can''t publish';
  -- Sam may see the streak and movement; Bea nothing yet.
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', sam, array['streak', 'move', 'streak']);
  perform public.hl_publish_progress('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    '{"streak":{"days":12,"level":5},"habits":{"list":[{"title":"Walk after dinner"}]},"move":{"minutes":95},"weight":{"change":-2.3},"secret":{"x":1},"note":"text"}');
end $$;
select pg_temp.as_admin();
do $$ declare p jsonb; begin
  select progress into p from hl.calendars where id = '11111111-1111-4111-8111-111111111111';
  assert p ? 'streak' and p ? 'move' and not p ? 'habits' and not p ? 'weight' and not p ? 'secret' and not p ? 'note', 'only what someone may see is stored: ' || p::text;
end $$;
select pg_temp.as_user('a');
do $$ declare r jsonb; begin
  r := public.hl_following();
  assert r->0->'progress' = '{"streak":{"days":12,"level":5},"move":{"minutes":95}}'::jsonb, 'Sam sees streak and movement: ' || r::text;
  assert r->0->'access' = '["move","streak"]'::jsonb and r->0->>'progress_at' is not null, 'and knows what was shared and when';
end $$;
select pg_temp.as_user('b');
do $$ declare r jsonb; begin
  r := public.hl_following();
  assert r->0->'progress' = '{}'::jsonb and r->0->'progress_at' = 'null'::jsonb, 'Bea sees no progress: ' || r::text;
end $$;

-- Joining as yourself, and leaving again. A first name alone is no longer enough.
select pg_temp.as_anon();
do $$ begin
  assert pg_temp.fails($q$select public.hl_join('11111111-1111-4111-8111-111111111111', 'ev1', 'Mallory')$q$) ~ 'permission denied', 'joining needs an account';
  assert pg_temp.fails($q$select public.hl_cheer('11111111-1111-4111-8111-111111111111', 'Mallory', 'hi')$q$) ~ 'permission denied', 'so does cheering';
  assert pg_temp.fails($q$select public.hl_cheer_me('11111111-1111-4111-8111-111111111111', 'hi')$q$) ~ 'permission denied', 'in the new way too';
  assert public.hl_calendar('11111111-1111-4111-8111-111111111111')->>'name' = 'Alex', 'the invitation still says whose link it is';
end $$;
select pg_temp.as_user('c');
do $$ begin
  assert pg_temp.fails($q$select public.hl_join('11111111-1111-4111-8111-111111111111', 'ev1', 'Sam')$q$) ~ 'permission denied', 'an account can''t join under a name it types either';
  assert pg_temp.fails($q$select public.hl_cheer_me('11111111-1111-4111-8111-111111111111', 'hi')$q$) ~ 'not supporting', 'only a supporter of this person can cheer them';
end $$;
select pg_temp.as_admin();
insert into hl.signups (calendar_id, event_id, name) values (:cal, 'ev1', 'bea'); -- Bea joined from the link, back when a first name was enough
select pg_temp.as_user('a');
do $$ declare r jsonb; begin
  assert pg_temp.fails($q$select public.hl_join_me('11111111-1111-4111-8111-111111111111', 'nope')$q$) ~ 'no longer', 'an unknown activity';
  r := public.hl_join_me('11111111-1111-4111-8111-111111111111', 'ev1');
  assert (r->>'going')::int = 2, 'Sam joins: ' || r::text;
  r := public.hl_join_me('11111111-1111-4111-8111-111111111111', 'ev1');
  assert (r->>'going')::int = 2, 'joining twice counts once';
  assert (public.hl_following()->0->'events'->0->>'mine')::boolean, 'the join shows as mine';
end $$;
select pg_temp.as_user('b');
do $$ declare r jsonb; begin
  assert not (public.hl_following()->0->'events'->0->>'mine')::boolean, 'Sam''s join is not Bea''s';
  r := public.hl_join_me('11111111-1111-4111-8111-111111111111', 'ev1');
  assert (r->>'going')::int = 2, 'the join Bea made from the link becomes hers (no second "Bea"): ' || r::text;
  assert (public.hl_following()->0->'events'->0->>'mine')::boolean, 'and shows as hers';
  r := public.hl_leave('11111111-1111-4111-8111-111111111111', 'ev1');
  assert (r->>'going')::int = 1, 'Bea leaves: ' || r::text;
  perform public.hl_join_me('11111111-1111-4111-8111-111111111111', 'ev1');
end $$;
select pg_temp.as_user('a');
do $$ begin
  perform public.hl_cheer_me('11111111-1111-4111-8111-111111111111', '  So proud of you!  ');
  assert pg_temp.fails($q$select public.hl_cheer_me('11111111-1111-4111-8111-111111111111', '   ')$q$) ~ 'short message', 'a cheer needs words';
end $$;
select pg_temp.as_anon();
do $$ declare ch jsonb; begin
  ch := public.hl_cheers('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert jsonb_array_length(ch) = 1 and ch->0->>'name' = 'Sam' and ch->0->>'message' = 'So proud of you!', 'the cheer arrives under the supporter''s name: ' || ch::text;
end $$;
select pg_temp.as_user('c');
do $$ begin
  assert pg_temp.fails($q$select public.hl_join_me('11111111-1111-4111-8111-111111111111', 'ev1')$q$) ~ 'not supporting', 'only a supporter joins as one';
  assert public.hl_following() = '[]'::jsonb, 'someone who follows nobody sees nobody';
  assert (public.hl_leave('11111111-1111-4111-8111-111111111111', 'ev1')->>'going')::int = 2, 'leaving something you never joined changes nothing';
end $$;
select pg_temp.as_anon();
do $$ declare s jsonb; begin
  s := public.hl_signups('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert jsonb_array_length(s) = 2, 'the person sees both joins: ' || s::text;
  -- An app from before supporters publishes the calendar again: the summary stays.
  perform public.hl_publish('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'Alex', jsonb_build_array(jsonb_build_object('id', 'ev1', 'title', 'Walk with friends', 'date', current_date + 1, 'time', '18:30')));
end $$;
select pg_temp.as_user('a');
do $$ begin
  assert public.hl_following()->0->'progress' ? 'streak', 'publishing the calendar leaves the summary alone';
  assert public.hl_following()->0->'events'->0->>'time' = '18:30' and (public.hl_following()->0->'events'->0->>'mine')::boolean, 'and a changed activity keeps its joins';
end $$;

-- Taking access away removes it at once — also from what is stored.
select pg_temp.as_anon();
do $$ declare sam bigint; begin
  sam := (public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->0->>'id')::bigint;
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', sam, array['move']);
end $$;
select pg_temp.as_user('a');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"move":{"minutes":95}}'::jsonb, 'the streak is gone for Sam: ' || public.hl_following()::text;
end $$;
select pg_temp.as_admin();
do $$ begin
  assert (select progress = '{"move":{"minutes":95}}'::jsonb from hl.calendars where id = '11111111-1111-4111-8111-111111111111'), 'and no longer stored';
end $$;

-- A default for everyone who supports you, adjusted for one person.
-- (Here: Sam was given movement himself; Bea was never given anything, so she follows the default.)
select pg_temp.as_anon();
do $$ declare st jsonb; begin
  assert public.hl_supporter_settings('11111111-1111-4111-8111-111111111111', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') is null, 'a wrong key shows no settings';
  assert pg_temp.fails($q$select public.hl_set_default_access('11111111-1111-4111-8111-111111111111', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', array['weight'])$q$) ~ 'not allowed', 'a wrong key can''t set the default';
  assert pg_temp.fails($q$select public.hl_set_default_access('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', array['diary'])$q$) ~ 'bad access', 'the default takes only the four known things';
  st := public.hl_supporter_settings('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert st->'default' = '[]'::jsonb, 'no default until one is chosen: ' || st::text;
  perform public.hl_set_default_access('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', array['streak', 'habits', 'streak']);
  st := public.hl_supporter_settings('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert st->'default' = '["habits","streak"]'::jsonb, 'the default is kept: ' || st::text;
  assert st->'supporters'->0->>'name' = 'Sam' and (st->'supporters'->0->>'own')::boolean and st->'supporters'->0->'access' = '["move"]'::jsonb, 'Sam keeps what was chosen for him: ' || st::text;
  assert st->'supporters'->1->>'name' = 'Bea' and not (st->'supporters'->1->>'own')::boolean and st->'supporters'->1->'access' = '["habits","streak"]'::jsonb, 'Bea follows the default: ' || st::text;
  assert public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') = st->'supporters', 'an app from before defaults gets the same list (what each one sees)';
  -- The phone publishes again: now the default's parts are kept too.
  perform public.hl_publish_progress('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    '{"streak":{"days":12,"level":5},"habits":{"list":[{"title":"Walk after dinner"}]},"move":{"minutes":95},"weight":{"change":-2.3}}');
end $$;
select pg_temp.as_user('b');
do $$ declare r jsonb; begin
  r := public.hl_following();
  assert r->0->'access' = '["habits","streak"]'::jsonb and r->0->'progress' ? 'streak' and r->0->'progress' ? 'habits' and not r->0->'progress' ? 'move' and not r->0->'progress' ? 'weight', 'Bea sees the default: ' || r::text;
end $$;
select pg_temp.as_user('a');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"move":{"minutes":95}}'::jsonb, 'Sam sees what was chosen for him, not the default: ' || public.hl_following()::text;
end $$;
-- Someone new starts with the default.
select pg_temp.as_user('c');
do $$ declare r jsonb; begin
  perform public.hl_follow('11111111-1111-4111-8111-111111111111', 'Cy');
  r := public.hl_following();
  assert r->0->'access' = '["habits","streak"]'::jsonb and r->0->'progress' ? 'streak' and not r->0->'progress' ? 'move', 'a new supporter sees the default straight away: ' || r::text;
  perform public.hl_unfollow('11111111-1111-4111-8111-111111111111');
end $$;
-- Sam is put back on the default; then the default itself changes.
select pg_temp.as_anon();
do $$ declare sam bigint; begin
  sam := (public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->0->>'id')::bigint;
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', sam, null);
  assert not (public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->0->>'own')::boolean, 'Sam follows the default again';
end $$;
select pg_temp.as_user('a');
do $$ declare r jsonb; begin
  r := public.hl_following();
  assert r->0->'progress' ? 'streak' and r->0->'progress' ? 'habits' and not r->0->'progress' ? 'move', 'back on the default, Sam sees what everyone sees: ' || r::text;
end $$;
select pg_temp.as_admin();
do $$ begin
  assert (select not progress ? 'move' and progress ? 'streak' from hl.calendars where id = '11111111-1111-4111-8111-111111111111'), 'movement, which nobody may see now, is no longer stored';
end $$;
select pg_temp.as_anon();
select public.hl_set_default_access(:cal, :key, array['streak']);
select pg_temp.as_user('b');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"streak":{"days":12,"level":5}}'::jsonb, 'a narrower default narrows it for everyone on it: ' || public.hl_following()::text;
end $$;
select pg_temp.as_admin();
do $$ begin
  assert (select progress = '{"streak":{"days":12,"level":5}}'::jsonb from hl.calendars where id = '11111111-1111-4111-8111-111111111111'), 'and what the default no longer shows is not stored';
end $$;
-- Health rings are a part like the others: shown only where they were switched on.
select pg_temp.as_anon();
do $$ declare bea bigint; begin
  bea := (public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->1->>'id')::bigint;
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', bea, array['rings']);
  perform public.hl_publish_progress('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    '{"streak":{"days":12,"level":5},"rings":{"week":"2026-11-30","list":[{"id":"heart","pct":63}]},"weight":{"change":-2.3}}');
end $$;
select pg_temp.as_user('b');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"rings":{"week":"2026-11-30","list":[{"id":"heart","pct":63}]}}'::jsonb, 'Bea sees the rings and nothing else: ' || public.hl_following()::text;
end $$;
select pg_temp.as_user('a');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"streak":{"days":12,"level":5}}'::jsonb, 'Sam, on a default without rings, doesn''t: ' || public.hl_following()::text;
end $$;
select pg_temp.as_anon();
do $$ declare bea bigint; begin
  bea := (public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->1->>'id')::bigint;
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', bea, null);
end $$;
select pg_temp.as_admin();
do $$ begin
  assert (select not progress ? 'rings' from hl.calendars where id = '11111111-1111-4111-8111-111111111111'), 'rings nobody may see are no longer stored';
end $$;

-- An explicit "nothing" for one person holds, whatever the default says.
select pg_temp.as_anon();
do $$ declare bea bigint; begin
  bea := (public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->1->>'id')::bigint;
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', bea, '{}');
end $$;
select pg_temp.as_user('b');
do $$ begin
  assert public.hl_following()->0->'progress' = '{}'::jsonb and public.hl_following()->0->'access' = '[]'::jsonb, 'Bea was given nothing, on purpose: ' || public.hl_following()::text;
end $$;
-- (Back to how it was for the rest of this file: no default, movement for Sam, Bea on the default.)
select pg_temp.as_anon();
do $$ declare list jsonb; begin
  list := public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  perform public.hl_set_default_access('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{}');
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', (list->0->>'id')::bigint, array['move']);
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', (list->1->>'id')::bigint, null);
  perform public.hl_publish_progress('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{"streak":{"days":12,"level":5},"move":{"minutes":95}}');
end $$;

-- Removing a supporter: nothing left for them, their join goes too.
select pg_temp.as_anon();
do $$ declare sam bigint; begin
  sam := (public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->0->>'id')::bigint;
  perform public.hl_remove_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', sam);
  assert jsonb_array_length(public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')) = 1, 'one supporter left';
  assert jsonb_array_length(public.hl_signups('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')) = 1, 'Sam''s join went with him';
end $$;
select pg_temp.as_user('a');
do $$ begin
  assert public.hl_following() = '[]'::jsonb, 'Sam follows nobody now';
end $$;
select pg_temp.as_admin();
do $$ begin
  assert (select progress = '{}'::jsonb from hl.calendars where id = '11111111-1111-4111-8111-111111111111'), 'the summary Sam could see is no longer stored';
end $$;

-- A supporter who follows again starts with nothing; stopping removes their joins.
select pg_temp.as_user('a');
do $$ begin
  perform public.hl_follow('11111111-1111-4111-8111-111111111111', 'Sam');
  assert public.hl_following()->0->'access' = '[]'::jsonb, 'following again gives no access back';
  perform public.hl_unfollow('11111111-1111-4111-8111-111111111111');
  assert public.hl_following() = '[]'::jsonb, 'unfollowed';
end $$;
select pg_temp.as_user('b');
select public.hl_unfollow(:cal);
select pg_temp.as_anon();
do $$ begin
  assert public.hl_signups('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') = '[]'::jsonb, 'Bea''s join went when she stopped supporting';
end $$;

-- Limits, and cleaning up: stop sharing removes the supporters; a deleted account leaves no trace.
select pg_temp.as_user('b');
select public.hl_follow(:cal, 'Bea');
select public.hl_join_me(:cal, 'ev1');
select pg_temp.as_admin();
delete from auth.users where id = '00000000-0000-4000-8000-00000000000b';
do $$ begin
  assert not exists (select 1 from hl.supporters), 'deleting an account removes it as a supporter';
  assert (select count(*) = 1 and bool_and(user_id is null) from hl.signups), 'its join stays as a name only';
end $$;
select pg_temp.as_user('c');
select public.hl_follow(:cal, 'Cy');
select pg_temp.as_anon();
select public.hl_unpublish(:cal, :key);
select pg_temp.as_admin();
do $$ begin
  assert not exists (select 1 from hl.supporters) and not exists (select 1 from hl.calendars), 'stop sharing removes the supporters with the calendar';
end $$;

\o
\echo supporters sql ok
