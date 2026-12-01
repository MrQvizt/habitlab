// The service behind tests/support.cjs: Supabase Auth and the hl_* functions, two ways.
//   standIn()   the rules of supabase/supporters.sql written out in a few lines of JavaScript —
//               needs nothing, so it runs everywhere (CI's browser suites use it).
//   postgres()  the real SQL: every call runs the actual function in a scratch Postgres that
//               tools/sql-tests.sh set up, as the role (anon / logged in) the app would have.
//               Used when HL_PG is set, to prove the app and the SQL agree on names, types and rules.
// Both answer rpc(fn, body, userEmail) with a value or { __status, message }, and can be looked
// into (peek) and tampered with (poke) by the tests. Accounts are kept here in both cases.
const { spawnSync } = require('child_process');

const SECTIONS = ['streak', 'habits', 'move', 'rings', 'weight'];
const REACTIONS = ['up', 'heart', 'rocket', 'star', 'strong', 'thanks'];
const NEED_LOGIN = ['hl_follow', 'hl_unfollow', 'hl_following', 'hl_join_me', 'hl_cheer_me', 'hl_leave', 'hl_my_data', 'hl_save_my_data', 'hl_delete_my_data'];
const fail = (message, status = 400) => ({ __status: status, message });

function standIn() {
  const cals = {};
  const data = {};
  let seq = 1;
  const owner = (b) => (cals[b.p_id]?.key === b.p_key ? cals[b.p_id] : null);
  const sees = (c, s) => s.access ?? c.defaultAccess; // a supporter's own list (a copy of the default from when they joined)
  const shown = (c, k) => c.defaultAccess.includes(k) || c.supporters.some((s) => sees(c, s).includes(k)); // someone may see it, now or on joining
  const prune = (c) => {
    c.progress = Object.fromEntries(Object.entries(c.progress).filter(([k]) => shown(c, k)));
  };
  const listOf = (c) => c.supporters.map((s) => ({ id: s.id, name: s.name, access: sees(c, s), own: sees(c, s).join() !== c.defaultAccess.join(), at: s.at }));
  const going = (c, ev) => c.signups.filter((s) => s.event === ev).length;
  const fns = {
    hl_publish(b) {
      const c = (cals[b.p_id] ||= { key: b.p_key, name: '', events: [], progress: {}, progressAt: null, defaultAccess: [], supporters: [], signups: [], cheers: [] });
      if (c.key !== b.p_key) return fail('not allowed');
      c.name = b.p_name;
      c.events = b.p_events;
      return null;
    },
    hl_unpublish(b) {
      if (owner(b)) delete cals[b.p_id];
      return null;
    },
    hl_calendar: (b) => (cals[b.p_id] ? { name: cals[b.p_id].name, events: cals[b.p_id].events.map((e) => ({ ...e, going: going(cals[b.p_id], e.id) })) } : null),
    // A first name used to be enough to join or cheer; both are closed now (an account is needed).
    hl_join: () => fail('permission denied for function hl_join', 401),
    hl_cheer: () => fail('permission denied for function hl_cheer', 401),
    hl_signups: (b) => (owner(b) ? owner(b).signups.map(({ event, name, at }) => ({ event, name, at })) : []),
    hl_cheers: (b) => (owner(b) ? owner(b).cheers.map(({ id, name, message, at, reaction, user }) => ({ id, name, message, at, reaction, reach: owner(b).supporters.some((s) => s.user === user) })) : []),
    // One of the list, or nothing ('' or null) to take it back.
    hl_react(b) {
      const r = String(b.p_reaction ?? '').trim() || null;
      if (r && !REACTIONS.includes(r)) return fail('bad reaction');
      const ch = owner(b)?.cheers.find((x) => x.id === b.p_cheer);
      if (!ch) return fail('not allowed');
      ch.reaction = r;
      ch.reactedAt = r ? new Date().toISOString() : null;
      return null;
    },
    hl_supporters: (b) => (owner(b) ? listOf(owner(b)) : []),
    hl_supporter_settings: (b) => (owner(b) ? { default: owner(b).defaultAccess, supporters: listOf(owner(b)) } : null),
    hl_set_default_access(b) {
      const c = owner(b);
      if (!c) return fail('not allowed');
      if (!(b.p_access || []).every((a) => SECTIONS.includes(a))) return fail('bad access');
      c.defaultAccess = [...new Set(b.p_access || [])].sort();
      prune(c);
      return null;
    },
    hl_set_supporter(b) {
      const s = owner(b)?.supporters.find((x) => x.id === b.p_supporter);
      if (!s) return fail('not allowed');
      if (!(b.p_access || []).every((a) => SECTIONS.includes(a))) return fail('bad access');
      s.access = b.p_access == null ? [...owner(b).defaultAccess] : [...new Set(b.p_access)].sort(); // no list: the default as it is now
      prune(owner(b));
      return null;
    },
    hl_remove_supporter(b) {
      const c = owner(b);
      const s = c?.supporters.find((x) => x.id === b.p_supporter);
      if (!s) return fail('not allowed');
      c.supporters = c.supporters.filter((x) => x !== s);
      c.signups = c.signups.filter((x) => x.user !== s.user);
      prune(c);
      return null;
    },
    hl_publish_progress(b) {
      const c = owner(b);
      if (!c) return fail('not allowed');
      c.progress = Object.fromEntries(Object.entries(b.p_progress).filter(([k, v]) => SECTIONS.includes(k) && v && typeof v === 'object' && shown(c, k)));
      c.progressAt = new Date().toISOString();
      return null;
    },
    // ---- logged in ----
    hl_follow(b, u) {
      const c = cals[b.p_id];
      if (!c) return fail('This link isn’t shared any more');
      const mine = c.supporters.find((s) => s.user === u);
      if (mine) mine.name = b.p_name;
      else c.supporters.push({ id: seq++, user: u, name: b.p_name, access: [...c.defaultAccess], at: new Date().toISOString() }); // starts with the default
      return { id: b.p_id, name: c.name };
    },
    hl_unfollow(b, u) {
      const c = cals[b.p_id];
      if (!c) return null;
      c.supporters = c.supporters.filter((s) => s.user !== u);
      c.signups = c.signups.filter((s) => s.user !== u);
      prune(c);
      return null;
    },
    hl_following: (b, u) => Object.entries(cals).filter(([, c]) => c.supporters.some((s) => s.user === u)).map(([id, c]) => {
      const s = c.supporters.find((x) => x.user === u);
      return {
        id, name: c.name, me: s.name, since: s.at, access: sees(c, s),
        progress: Object.fromEntries(Object.entries(c.progress).filter(([k]) => sees(c, s).includes(k))),
        progress_at: sees(c, s).length ? c.progressAt : null,
        cheers: c.cheers.filter((ch) => ch.user === u).slice(0, 10).map(({ id, message, at, reaction, reactedAt }) => ({ id, message, at, reaction, reacted_at: reactedAt })), // yours only
        events: c.events.map((e) => ({ ...e, going: going(c, e.id), mine: c.signups.some((g) => g.event === e.id && g.user === u) })),
      };
    }),
    hl_join_me(b, u) {
      const c = cals[b.p_id];
      const s = c?.supporters.find((x) => x.user === u);
      if (!s) return fail('You’re not supporting this person any more');
      if (!c.events.some((e) => e.id === b.p_event)) return fail('This activity is no longer on the calendar');
      if (!c.signups.some((g) => g.event === b.p_event && g.user === u)) c.signups.push({ event: b.p_event, name: s.name, at: new Date().toISOString(), user: u });
      return { going: going(c, b.p_event) };
    },
    hl_cheer_me(b, u) {
      const c = cals[b.p_id];
      const s = c?.supporters.find((x) => x.user === u);
      if (!s) return fail('You’re not supporting this person any more');
      if (!String(b.p_message || '').trim()) return fail('Please write a short message (up to 200 characters)');
      c.cheers.unshift({ id: seq++, name: s.name, message: b.p_message.trim(), at: new Date().toISOString(), user: u, reaction: null, reactedAt: null });
      return null;
    },
    hl_leave(b, u) {
      const c = cals[b.p_id];
      if (c) c.signups = c.signups.filter((g) => !(g.event === b.p_event && g.user === u));
      return { going: c ? going(c, b.p_event) : 0 };
    },
    hl_my_data: (b, u) => data[u] || null,
    hl_save_my_data(b, u) {
      data[u] = { data: b.p_data, saved_at: b.p_saved_at };
      return new Date().toISOString();
    },
  };
  return {
    kind: 'stand-in',
    addUser() {},
    rpc(fn, body, user) {
      if (!fns[fn]) return fail(`no function ${fn}`, 404);
      if (NEED_LOGIN.includes(fn) && !user) return fail(`permission denied for function ${fn}`, 401);
      return fns[fn](body, user);
    },
    /** What is stored for a calendar. */
    peek(id) {
      const c = cals[id];
      return c ? { name: c.name, events: c.events.map((e) => e.id), progress: c.progress, default: c.defaultAccess, signups: c.signups.map(({ event, name, user }) => ({ event, name, user })), supporters: c.supporters.map((x) => ({ name: x.name, user: x.user, access: x.access, sees: sees(c, x) })), cheers: c.cheers.map(({ name, message, reaction }) => ({ name, message, reaction })) } : null;
    },
    /** Put hostile text where a person's name and their summary are stored. */
    poke(id, { name, habitTitle, streakTitle }) {
      const c = cals[id];
      if (name != null) c.name = name;
      if (habitTitle != null && c.progress.habits) c.progress.habits.list[0].title = habitTitle;
      if (streakTitle != null && c.progress.streak) c.progress.streak.title = streakTitle;
    },
  };
}

function postgres(conn) {
  const args = conn.split(/\s+/).filter(Boolean);
  const psql = (sql) => {
    const r = spawnSync('psql', [...args, '-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { input: sql, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(((r.stderr || '').match(/ERROR:\s*(.*)/) || [null, r.stderr || 'psql failed'])[1].trim());
    return r.stdout;
  };
  const lit = (v) => `'${String(v).replace(/'/g, "''")}'`;
  const one = (sql) => JSON.parse(psql(`select '@@' || (${sql})::text;`).split('\n').find((l) => l.startsWith('@@')).slice(2));
  // The functions as the database has them: argument names and types, and what they return.
  const sig = Object.fromEntries(one(`select json_agg(json_build_object('fn', p.proname, 'names', coalesce(p.proargnames, '{}'), 'types', (select coalesce(json_agg(t::regtype::text order by n), '[]') from unnest(p.proargtypes::oid[]) with ordinality as x(t, n)), 'ret', p.prorettype::regtype::text))
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'public' and p.proname like 'hl\\_%'`).map((f) => [f.fn, f]));
  const ids = {}; // email → the account's id
  return {
    kind: 'postgres',
    addUser(email) {
      ids[email] = one('select to_json(gen_random_uuid())');
      psql(`insert into auth.users (id, email) values (${lit(ids[email])}, ${lit(email)});`);
    },
    rpc(fn, body, user) {
      const f = sig[fn];
      // Like the real API: the function must exist with exactly these argument names.
      if (!f || Object.keys(body).sort().join() !== [...f.names].sort().join()) return fail(`Could not find the function public.${fn}(${Object.keys(body).join(', ')}) in the schema cache`, 404);
      const list = f.names.map((n, i) => {
        const v = body[n];
        const t = f.types[i];
        return `${n} => ${v === null ? 'null' : t === 'jsonb' ? lit(JSON.stringify(v)) : t.endsWith('[]') ? `array[${v.map(lit).join(',')}]` : lit(v)}::${t}`; // (null stays null: "use my default")
      }).join(', ');
      const call = `public.${fn}(${list})`;
      try {
        const out = psql(`begin; set local role ${user ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', ${lit(user ? ids[user] : '')}, true);
          ${f.ret === 'void' ? `select ${call}; select '@@null';` : `select '@@' || coalesce(to_jsonb(${call}), 'null'::jsonb)::text;`} commit;`);
        return JSON.parse(out.split('\n').find((l) => l.startsWith('@@')).slice(2));
      } catch (e) {
        return fail(e.message, /permission denied/.test(e.message) ? 401 : 400);
      }
    },
    peek(id) {
      const emails = Object.fromEntries(Object.entries(ids).map(([e, u]) => [u, e]));
      const c = one(`select to_json(x) from (select c.name, c.progress, c.default_access as default,
        (select coalesce(json_agg(e.id), '[]') from hl.events e where e.calendar_id = c.id) as events,
        (select coalesce(json_agg(json_build_object('event', g.event_id, 'name', g.name, 'user', g.user_id) order by g.id), '[]') from hl.signups g where g.calendar_id = c.id) as signups,
        (select coalesce(json_agg(json_build_object('name', s.name, 'user', s.user_id, 'access', s.access, 'sees', coalesce(s.access, c.default_access)) order by s.id), '[]') from hl.supporters s where s.calendar_id = c.id) as supporters,
        (select coalesce(json_agg(json_build_object('name', h.name, 'message', h.message, 'reaction', h.reaction) order by h.id desc), '[]') from hl.cheers h where h.calendar_id = c.id) as cheers
        from (select 1) o left join hl.calendars c on c.id = ${lit(id)}) x`);
      if (!c?.name && !c?.events?.length) return null;
      for (const k of ['signups', 'supporters']) for (const r of c[k]) r.user = r.user ? emails[r.user] || r.user : null;
      return c;
    },
    poke(id, { name, habitTitle, streakTitle }) {
      if (name != null) psql(`update hl.calendars set name = ${lit(name)} where id = ${lit(id)};`);
      if (habitTitle != null) psql(`update hl.calendars set progress = jsonb_set(progress, '{habits,list,0,title}', to_jsonb(${lit(habitTitle)}::text)) where id = ${lit(id)} and progress ? 'habits';`);
      if (streakTitle != null) psql(`update hl.calendars set progress = jsonb_set(progress, '{streak,title}', to_jsonb(${lit(streakTitle)}::text)) where id = ${lit(id)} and progress ? 'streak';`);
    },
  };
}

module.exports = { standIn, postgres };
