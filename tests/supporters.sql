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

-- Reactions: the person answers a cheer with one sign; only the supporter who sent it is shown that.
do $$ declare ch jsonb; id bigint; begin
  ch := public.hl_cheers('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  id := (ch->0->>'id')::bigint;
  assert ch->0->>'reaction' is null and (ch->0->>'reach')::boolean, 'a cheer starts without a reaction, and one would reach its sender: ' || ch::text;
  assert pg_temp.fails(format($q$select public.hl_react('11111111-1111-4111-8111-111111111111', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', %s, 'heart')$q$, id)) ~ 'not allowed', 'reacting needs the person''s key';
  assert pg_temp.fails(format($q$select public.hl_react('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', %s, 'heart')$q$, id + 1000)) ~ 'not allowed', 'and a cheer of theirs';
  assert pg_temp.fails(format($q$select public.hl_react('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', %s, 'Nice one, thanks!')$q$, id)) ~ 'bad reaction', 'a reaction is one of the list, never words';
  assert (public.hl_cheers('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->0->>'reaction') is null, 'nothing was stored by the refused tries';
  perform public.hl_react('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', id, 'heart');
  ch := public.hl_cheers('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert ch->0->>'reaction' = 'heart', 'the person sees their own reaction: ' || ch::text;
end $$;
select pg_temp.as_user('a');
do $$ declare mine jsonb; id bigint; begin
  mine := public.hl_following()->0->'cheers';
  assert jsonb_array_length(mine) = 1 and mine->0->>'message' = 'So proud of you!' and mine->0->>'reaction' = 'heart' and mine->0->>'reacted_at' is not null, 'Sam sees the cheer they sent, with the reaction: ' || mine::text;
  id := (mine->0->>'id')::bigint;
  assert pg_temp.fails(format($q$select public.hl_react('11111111-1111-4111-8111-111111111111', '', %s, 'star')$q$, id)) ~ 'not allowed', 'a supporter cannot react (to their own cheer or any other)';
end $$;
select pg_temp.as_user('b');
do $$ begin
  assert public.hl_following()->0->'cheers' = '[]'::jsonb, 'Bea sees nobody else''s cheers: ' || (public.hl_following()->0->'cheers')::text;
end $$;
select pg_temp.as_anon();
do $$ declare id bigint; begin
  id := (public.hl_cheers('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->0->>'id')::bigint;
  perform public.hl_react('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', id, 'rocket');
  assert public.hl_cheers('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->0->>'reaction' = 'rocket', 'a reaction can be changed (one per cheer)';
  perform public.hl_react('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', id, '');
end $$;
select pg_temp.as_user('a');
do $$ declare mine jsonb; begin
  mine := public.hl_following()->0->'cheers';
  assert mine->0->>'reaction' is null and mine->0->>'reacted_at' is null, 'and taken back: ' || mine::text;
end $$;
select pg_temp.as_anon();
do $$ begin
  perform public.hl_react('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', (public.hl_cheers('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->0->>'id')::bigint, 'star');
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

-- A default: what a new supporter starts with. It never changes the people already there.
-- (Here: Sam was given movement; Bea joined when there was no default, so she sees nothing.)
select pg_temp.as_anon();
do $$ declare st jsonb; begin
  assert public.hl_supporter_settings('11111111-1111-4111-8111-111111111111', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') is null, 'a wrong key shows no settings';
  assert pg_temp.fails($q$select public.hl_set_default_access('11111111-1111-4111-8111-111111111111', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', array['weight'])$q$) ~ 'not allowed', 'a wrong key can''t set the default';
  assert pg_temp.fails($q$select public.hl_set_default_access('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', array['diary'])$q$) ~ 'bad access', 'the default takes only known parts';
  st := public.hl_supporter_settings('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert st->'default' = '[]'::jsonb, 'no default until one is chosen: ' || st::text;
  perform public.hl_set_default_access('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', array['streak', 'habits', 'streak']);
  st := public.hl_supporter_settings('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert st->'default' = '["habits","streak"]'::jsonb, 'the default is kept: ' || st::text;
  assert st->'supporters'->0->>'name' = 'Sam' and st->'supporters'->0->'access' = '["move"]'::jsonb, 'Sam keeps what he had: ' || st::text;
  assert st->'supporters'->1->>'name' = 'Bea' and st->'supporters'->1->'access' = '[]'::jsonb, 'Bea, already there, is not given the new default: ' || st::text;
  assert public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') = st->'supporters', 'the plain list says the same';
  -- The phone publishes: the default's parts are kept ready for whoever joins next.
  perform public.hl_publish_progress('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    '{"streak":{"days":12,"level":5},"habits":{"list":[{"title":"Walk after dinner"}]},"move":{"minutes":95},"weight":{"change":-2.3}}');
end $$;
select pg_temp.as_admin();
do $$ declare p jsonb; begin
  select progress into p from hl.calendars where id = '11111111-1111-4111-8111-111111111111';
  assert p ? 'streak' and p ? 'habits' and p ? 'move' and not p ? 'weight', 'kept: what Sam sees and what the default shows — nothing else: ' || p::text;
end $$;
select pg_temp.as_user('b');
do $$ begin
  assert public.hl_following()->0->'progress' = '{}'::jsonb and public.hl_following()->0->'access' = '[]'::jsonb, 'Bea still sees nothing: ' || public.hl_following()::text;
end $$;
select pg_temp.as_user('a');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"move":{"minutes":95}}'::jsonb, 'Sam still sees movement only: ' || public.hl_following()::text;
end $$;
-- Someone new starts with the default — and sees it at once, before the person's phone does anything.
select pg_temp.as_user('c');
do $$ declare r jsonb; begin
  perform public.hl_follow('11111111-1111-4111-8111-111111111111', 'Cy');
  r := public.hl_following();
  assert r->0->'access' = '["habits","streak"]'::jsonb, 'a new supporter starts with the default: ' || r::text;
  assert r->0->'progress' ? 'streak' and r->0->'progress' ? 'habits' and not r->0->'progress' ? 'move', 'and sees it straight away: ' || r::text;
end $$;
-- Ticking something off for Cy alone: the default stays as it is.
select pg_temp.as_anon();
do $$ declare st jsonb; cy bigint; begin
  st := public.hl_supporter_settings('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert st->'supporters'->2->>'name' = 'Cy' and not (st->'supporters'->2->>'own')::boolean, 'Cy has exactly the default: ' || st::text;
  cy := (st->'supporters'->2->>'id')::bigint;
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', cy, array['streak']);
  st := public.hl_supporter_settings('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert st->'default' = '["habits","streak"]'::jsonb and st->'supporters'->2->'access' = '["streak"]'::jsonb and (st->'supporters'->2->>'own')::boolean, 'Cy has less; the default is untouched: ' || st::text;
end $$;
select pg_temp.as_user('c');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"streak":{"days":12,"level":5}}'::jsonb, 'Cy no longer sees the habits: ' || public.hl_following()::text;
end $$;
-- The default changes: nobody already there changes with it.
select pg_temp.as_anon();
do $$ begin
  perform public.hl_set_default_access('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', array['weight']);
  perform public.hl_publish_progress('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    '{"streak":{"days":12,"level":5},"habits":{"list":[{"title":"Walk after dinner"}]},"move":{"minutes":95},"weight":{"change":-2.3}}');
end $$;
select pg_temp.as_user('c');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"streak":{"days":12,"level":5}}'::jsonb, 'a new default leaves Cy as he was: ' || public.hl_following()::text;
end $$;
select pg_temp.as_user('a');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"move":{"minutes":95}}'::jsonb, 'and Sam: ' || public.hl_following()::text;
end $$;
select pg_temp.as_admin();
do $$ declare p jsonb; begin
  select progress into p from hl.calendars where id = '11111111-1111-4111-8111-111111111111';
  assert p ? 'streak' and p ? 'move' and p ? 'weight' and not p ? 'habits', 'stored: what Cy and Sam see and what the default shows now; habits, which nobody sees, are gone: ' || p::text;
end $$;
-- "Set to my default": the default as it is now becomes Cy's list.
select pg_temp.as_anon();
do $$ declare st jsonb; begin
  st := public.hl_supporter_settings('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', (st->'supporters'->2->>'id')::bigint, null);
  st := public.hl_supporter_settings('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert st->'supporters'->2->'access' = '["weight"]'::jsonb and not (st->'supporters'->2->>'own')::boolean, 'Cy has the default again: ' || st::text;
end $$;
select pg_temp.as_user('c');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"weight":{"change":-2.3}}'::jsonb, 'and sees what it shows: ' || public.hl_following()::text;
  perform public.hl_unfollow('11111111-1111-4111-8111-111111111111');
end $$;
-- Health rings are a part like the others: shown only where they were switched on.
select pg_temp.as_anon();
do $$ declare bea bigint; begin
  perform public.hl_set_default_access('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '{}');
  bea := (public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->1->>'id')::bigint;
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', bea, array['rings']);
  perform public.hl_publish_progress('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    '{"streak":{"days":12,"level":5},"move":{"minutes":95},"rings":{"week":"2026-11-30","list":[{"id":"heart","pct":63}]},"weight":{"change":-2.3}}');
end $$;
select pg_temp.as_user('b');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"rings":{"week":"2026-11-30","list":[{"id":"heart","pct":63}]}}'::jsonb, 'Bea sees the rings and nothing else: ' || public.hl_following()::text;
end $$;
select pg_temp.as_user('a');
do $$ begin
  assert public.hl_following()->0->'progress' = '{"move":{"minutes":95}}'::jsonb, 'Sam, without rings, doesn''t: ' || public.hl_following()::text;
end $$;
-- Nothing for Bea again (as it was for the rest of this file: no default, movement for Sam).
select pg_temp.as_anon();
do $$ declare bea bigint; begin
  bea := (public.hl_supporters('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->1->>'id')::bigint;
  perform public.hl_set_supporter('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', bea, '{}');
end $$;
select pg_temp.as_admin();
do $$ begin
  assert (select progress = '{"move":{"minutes":95}}'::jsonb from hl.calendars where id = '11111111-1111-4111-8111-111111111111'), 'rings and the rest, which nobody may see now, are no longer stored';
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

-- Cheers from before reactions: they get an account only where it is certain whose they are.
select pg_temp.as_admin();
update hl.supporters set created_at = timestamptz '2026-11-29 10:00+00' where name = 'Cy';
insert into hl.cheers (calendar_id, name, message, created_at) values
  (:cal, 'cy', 'sent after joining', timestamptz '2026-11-30 10:00+00'),
  (:cal, 'Cy', 'sent before Cy had an account', timestamptz '2026-11-28 10:00+00'),
  (:cal, 'Dana', 'from when a first name was enough', timestamptz '2026-11-30 10:00+00');
\i supabase/supporters.sql
do $$ begin
  assert (select user_id = '00000000-0000-4000-8000-00000000000c' from hl.cheers where message = 'sent after joining'), 'a cheer from the one supporter of that name, sent after they joined, becomes theirs';
  assert (select bool_and(user_id is null) from hl.cheers where message in ('sent before Cy had an account', 'from when a first name was enough')), 'anything less certain stays without an account';
end $$;
select pg_temp.as_anon();
do $$ declare ch jsonb; begin
  ch := public.hl_cheers('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert (select bool_and((x->>'reach')::boolean = (x->>'message' = 'sent after joining')) from jsonb_array_elements(ch) x where x->>'name' in ('cy', 'Cy', 'Dana')), 'a reaction reaches only a cheer with a supporter behind it: ' || ch::text;
  assert (select not (x->>'reach')::boolean from jsonb_array_elements(ch) x where x->>'message' = 'So proud of you!'), 'Sam was removed: a reaction to their cheer would reach nobody';
end $$;
select pg_temp.as_user('c');
select public.hl_cheer_me(:cal, 'Go on!');
do $$ begin
  assert jsonb_array_length(public.hl_following()->0->'cheers') = 2, 'Cy sees the two cheers that are theirs: ' || (public.hl_following()->0->'cheers')::text;
end $$;
select public.hl_unfollow(:cal);
select pg_temp.as_anon();
do $$ declare ch jsonb; begin
  ch := public.hl_cheers('11111111-1111-4111-8111-111111111111', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert (select not (x->>'reach')::boolean from jsonb_array_elements(ch) x where x->>'message' = 'Go on!'), 'after they stop supporting, the cheer stays but a reaction reaches nobody: ' || ch::text;
end $$;
select pg_temp.as_user('c');
select public.hl_follow(:cal, 'Cy');
select pg_temp.as_admin();
delete from auth.users where id = '00000000-0000-4000-8000-00000000000c';
do $$ begin
  assert (select count(*) = 1 and bool_and(user_id is null) from hl.cheers where message = 'Go on!'), 'a deleted account leaves its cheers as a name and a message';
end $$;
insert into auth.users (id) values ('00000000-0000-4000-8000-00000000000c');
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
