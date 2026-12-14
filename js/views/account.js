// Account: log in so your progress is saved online and comes back on a new phone. Works before
// onboarding too ("Already have an account?"), so a new phone can pull everything down.
//
// #/account/supporter is the same screen for the other kind of account: a supporter's. It asks for
// a first name as well, opens on "Create account", and leads to the people you support.
import { esc, icon } from '../ui/dom.js';
import * as account from '../account.js';
import * as support from '../support.js';
import * as store from '../store.js';

let mode = 'login'; // 'login' | 'signup' | 'forgot'
let typedName = ''; // a supporter's first name, kept like the email
/** The supporter's way in: which step the address says ("" = create account). */
const supporterPath = () => {
  const m = location.hash.match(/^#\/account\/supporter(?:\/(login|forgot))?/);
  return m ? m[1] || 'signup' : '';
};
let sent = ''; // 'confirm' | 'reset' — an email is on its way
let busy = false;
let typedEmail = ''; // kept when the screen redraws (e.g. after a wrong password)

const ago = (ms) => {
  if (!ms) return 'not yet';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

const MESSAGES = {
  restored: 'Welcome back — your progress is here.',
  merged: 'Done — the progress on this phone and in your account are combined.',
  uploaded: 'Your progress is now saved to your account.',
  same: 'You’re logged in — everything is up to date.',
};

/**
 * This phone is used to support someone: remember it (and the name they see). An account that came
 * in this way without a plan is a supporter's from now on, so it opens the same way on another phone.
 */
export function enterSupporter(ctx, name = '') {
  const me = account.current();
  const known = ctx.state.supporter?.name || me?.name || String(name || '').trim().slice(0, 40);
  if (!ctx.state.supporter || (!ctx.state.supporter.name && known)) {
    ctx.update((st) => {
      st.supporter = { name: known };
      return st;
    }, { quiet: true, render: false });
  }
  if (me && !ctx.state.profile && (me.role !== 'supporter' || (known && !me.name))) account.setAbout({ role: 'supporter', ...(known ? { name: known } : {}) }).catch(() => {});
}

/**
 * After logging in: bring the phone and the account together, then say what happened.
 * `supporter`: they came in to support someone (or the account is a supporter's) — go to their people.
 */
export async function afterLogin(ctx, { supporter = false, name = '' } = {}) {
  const asSupporter = supporter || account.current()?.role === 'supporter';
  let outcome = '';
  try {
    outcome = await account.syncNow(ctx); // a plan saved with the account comes back, whatever kind it is
  } catch (e) {
    if (!asSupporter) {
      ctx.toast(`Logged in, but couldn’t reach your saved data: ${e.message}`);
      return ctx.rerender();
    }
  }
  if (asSupporter) {
    enterSupporter(ctx, name);
    if (supporter || !ctx.state.profile) {
      ctx.toast(ctx.state.supporter?.name ? `You’re in, ${ctx.state.supporter.name}.` : 'You’re in.');
      return ctx.go('#/support');
    }
  }
  if (ctx.state.profile?.demo) ctx.toast('Logged in. Demo data isn’t saved to your account — start your own plan and it will be.');
  else ctx.toast(MESSAGES[outcome] || MESSAGES.same);
  ctx.go(ctx.state.profile ? '#/today' : '#/start');
}

function loggedOut(state) {
  const sup = supporterPath();
  const back = sup ? (state.profile || state.supporter ? '#/support' : '#/start') : state.profile ? '#/settings' : '#/start';
  const head = `<a class="btn ghost small" href="${back}" style="margin:0 0 6px -10px">${icon('back')}${sup ? 'Back' : state.profile ? 'Settings' : 'Back'}</a>`;
  if (sent) {
    return `${head}<header class="page-head"><div><h1>Check your email</h1></div></header>
      <div class="card"><p style="margin-top:0">${sent === 'confirm' ? (sup ? `We sent you a link to confirm your email. Open it and you’re in${support.pendingName() ? ` — connected to <strong>${esc(support.pendingName())}</strong>` : support.pending() ? ', and connected to the person who invited you' : ''}. In the Habit Lab app on your phone, come back here afterwards and log in.` : 'We sent you a link to confirm your email. Open it, then come back here and log in.') : 'If there’s an account with that email, we sent a link to choose a new password.'}</p>
      <p class="muted" style="font-size:var(--text-sm)">Nothing there after a few minutes? Check spam.</p>
      <button class="btn primary" data-action="accountMode" data-m="login">Back to log in</button></div>`;
  }
  if (sup) return head + supporterForm(state, sup);
  if (mode === 'forgot') {
    return `${head}<header class="page-head"><div><h1>Forgot your password?</h1></div></header>
      <form class="card" data-form="accountForgot"><p class="muted" style="margin-top:0">We’ll email you a link to choose a new one.</p>
        <label class="field"><span>Email</span><input type="email" name="email" required autocomplete="email" inputmode="email" value="${esc(typedEmail)}"></label>
        <button class="btn primary block" ${busy ? 'disabled' : ''}>Send the link</button>
        <button type="button" class="btn ghost block" data-action="accountMode" data-m="login" style="margin-top:6px">Back to log in</button></form>`;
  }
  const signup = mode === 'signup';
  return `${head}<header class="page-head"><div><div class="eyebrow">Habit Network account</div><h1>${signup ? 'Create an account' : 'Log in'}</h1></div></header>
    <p class="muted" style="margin:-8px 0 14px">${signup ? 'One Habit Network account for Habit Lab and Lastly. Your progress is saved online, so it’s safe if you lose or change your phone.' : 'Log in with your Habit Network login to get your progress back, or to keep it saved.'}${state.profile && !state.profile.demo ? ' What’s on this phone now is kept and added to your account.' : ''}</p>
    <div class="segmented" role="tablist" aria-label="Log in or create an account" style="margin-bottom:12px"><button role="tab" class="${signup ? '' : 'on'}" aria-selected="${!signup}" data-action="accountMode" data-m="login">Log in</button><button role="tab" class="${signup ? 'on' : ''}" aria-selected="${signup}" data-action="accountMode" data-m="signup">Create account</button></div>
    <form class="card" data-form="accountSubmit">
      <label class="field"><span>Email</span><input type="email" name="email" required autocomplete="email" inputmode="email" value="${esc(typedEmail)}"></label>
      <label class="field"><span>Password${signup ? ' <span class="hint">at least 8 characters</span>' : ''}</span><input type="password" name="password" required minlength="${signup ? 8 : 1}" autocomplete="${signup ? 'new-password' : 'current-password'}"></label>
      <button class="btn primary large block" ${busy ? 'disabled' : ''}>${busy ? 'One moment…' : signup ? 'Create account' : 'Log in'}</button>
      ${signup ? '' : '<button type="button" class="btn ghost block" data-action="accountMode" data-m="forgot" style="margin-top:6px">Forgot password?</button>'}
    </form>
    <p class="muted" style="font-size:var(--text-xs)">Your data is stored privately with your account and only you can read it. Your shared calendar and friends’ names stay separate.</p>`;
}

/** A supporter's way in: create the account (with the name people will see) or log in. */
function supporterForm(state, step) {
  if (step === 'forgot') {
    return `<header class="page-head"><div><h1>Forgot your password?</h1></div></header>
      <form class="card" data-form="accountForgot"><p class="muted" style="margin-top:0">We’ll email you a link to choose a new one.</p>
        <label class="field"><span>Email</span><input type="email" name="email" required autocomplete="email" inputmode="email" value="${esc(typedEmail)}"></label>
        <button class="btn primary block" ${busy ? 'disabled' : ''}>Send the link</button>
        <button type="button" class="btn ghost block" data-action="accountMode" data-m="login" style="margin-top:6px">Back to log in</button></form>`;
  }
  const signup = step === 'signup';
  // Came here from someone's link: say that it connects by itself once they're in.
  const invited = support.pending() ? `<div class="notice ok" style="margin-bottom:14px">${icon('check')}<div>You’ll be connected to <strong>${esc(support.pendingName() || 'the person who invited you')}</strong> as soon as ${signup ? 'your account is ready' : 'you’re logged in'} — nothing to paste.</div></div>` : '';
  return `<header class="page-head"><div><div class="eyebrow">Support someone</div><h1>${signup ? 'Create a supporter account' : 'Log in'}</h1></div></header>
    <p class="muted" style="margin:-8px 0 14px">${signup ? 'An account for cheering someone on: follow how it’s going — the parts they choose to show you — join their walks and send a cheer. No plan to fill in.' : 'Log in with your Habit Network login to see the people you support.'}${state.profile && !state.profile.demo ? ' Your own progress on this phone is kept, and saved to the account too.' : ''}</p>
    ${invited}
    <div class="segmented" role="tablist" aria-label="Create a supporter account or log in" style="margin-bottom:12px"><button role="tab" class="${signup ? 'on' : ''}" aria-selected="${signup}" data-action="accountMode" data-m="signup">Create account</button><button role="tab" class="${signup ? '' : 'on'}" aria-selected="${!signup}" data-action="accountMode" data-m="login">Log in</button></div>
    <form class="card" data-form="accountSubmit">
      ${signup ? `<label class="field"><span>Your first name <span class="hint">What the people you support see</span></span><input type="text" name="name" required maxlength="40" autocomplete="given-name" value="${esc(typedName || state.supporter?.name || '')}"></label>` : ''}
      <label class="field"><span>Email</span><input type="email" name="email" required autocomplete="email" inputmode="email" value="${esc(typedEmail)}"></label>
      <label class="field"><span>Password${signup ? ' <span class="hint">at least 8 characters</span>' : ''}</span><input type="password" name="password" required minlength="${signup ? 8 : 1}" autocomplete="${signup ? 'new-password' : 'current-password'}"></label>
      <button class="btn primary large block" ${busy ? 'disabled' : ''}>${busy ? 'One moment…' : signup ? 'Create supporter account' : 'Log in'}</button>
      ${signup ? '' : '<button type="button" class="btn ghost block" data-action="accountMode" data-m="forgot" style="margin-top:6px">Forgot password?</button>'}
    </form>
    <p class="muted" style="font-size:var(--text-xs)">You only ever see what someone has chosen to show you. Your email is used to log in and isn’t shown to them.</p>`;
}

/** Logged in with a supporter's account and no plan of your own. */
function supporterAccount(state, me) {
  return `<a class="btn ghost small" href="#/support" style="margin:0 0 6px -10px">${icon('back')}People you support</a>
    <header class="page-head"><div><div class="eyebrow">Habit Network account</div><h1>Supporter account</h1></div></header>
    <div class="card"><div class="row between nowrap"><div style="min-width:0"><strong style="overflow-wrap:anywhere">${esc(me.email || 'Logged in')}</strong><small class="muted" style="display:block">For supporting someone — no plan of your own</small></div><span class="tag green">${icon('check')}Logged in</span></div>
      <form data-form="accountName" style="margin-top:14px"><label class="field"><span>Your first name <span class="hint">What the people you support see when you join or cheer</span></span><input type="text" name="name" required maxlength="40" autocomplete="given-name" value="${esc(state.supporter?.name || me.name || '')}"></label>
        <div class="row" style="flex-wrap:wrap;gap:8px"><button class="btn" ${busy ? 'disabled' : ''}>Save name</button><button type="button" class="btn ghost" data-action="accountLogout">Log out</button></div></form></div>
    <div class="card flat"><strong>Want a plan of your own too?</strong><p class="muted" style="font-size:var(--text-sm);margin:4px 0 10px">Meals, movement and a few small habits, built around you. You keep supporting the same people.</p><a class="btn small" href="#/start">Start my own plan</a></div>`;
}

function loggedIn(state, me) {
  if (me.arriving) return '<p class="muted" style="padding:28px 4px">One moment…</p>'; // from an email link: finding out whose account it is
  if (!state.profile && (state.supporter || me.role === 'supporter')) return supporterAccount(state, me);
  if (me.confirmed && !state.profile) {
    return `<header class="page-head"><div><div class="eyebrow">Habit Network account</div><h1>Email confirmed ✓</h1></div></header>
      <div class="card"><p style="margin-top:0"><strong>${esc(me.email || 'Your account')}</strong> is ready.</p>
        <p><strong>Using the Habit Lab app on your phone?</strong> Open it and go to <em>Settings → Save your progress → Log in</em> with this email. Everything on your phone is then saved to your account.</p>
        <p class="muted" style="font-size:var(--text-sm)">Want to use Habit Lab here in the browser instead? Start below — once your phone has saved its progress, logging in here brings it all in.</p>
        <div class="row" style="gap:8px;flex-wrap:wrap"><a class="btn primary" href="#/start">Start here</a><button class="btn ghost" data-action="accountSync">Check for saved progress</button></div></div>`;
  }
  return `<a class="btn ghost small" href="#/settings" style="margin:0 0 6px -10px">${icon('back')}Settings</a>
    <header class="page-head"><div><div class="eyebrow">Habit Network account</div><h1>Saved online</h1></div></header>
    <div class="card"><div class="row between nowrap"><div><strong>${esc(me.email || 'Logged in')}</strong><small class="muted" style="display:block">Last saved ${esc(ago(me.lastSync))}${me.pending ? ' · saving…' : ''}</small></div><span class="tag green">${icon('check')}On</span></div>
      <p class="muted" style="font-size:var(--text-sm)">Everything you log is saved to your account a few seconds later. Log in on a new phone to get it all back.</p>
      ${state.profile?.demo ? '<div class="notice info">Demo data isn’t saved to your account. Start your own plan and it will be.</div>' : ''}
      <div class="row" style="flex-wrap:wrap;gap:8px"><button class="btn" data-action="accountSync" ${busy ? 'disabled' : ''}>Save now</button><button class="btn ghost" data-action="accountLogout">Log out</button></div></div>
    ${deleteChoices()}`;
}

/** What to delete: only Habit Lab's data (the login stays), or the whole account. */
function deleteChoices() {
  return `<details class="card"><summary style="cursor:pointer"><strong>Delete data</strong></summary>
      <div style="margin-top:10px"><strong>Delete Habit Lab data</strong>
        <p class="muted" style="font-size:var(--text-sm);margin:4px 0 8px">Your plan, progress and the people you support are deleted from this phone and your account. Your Habit Network login, email and Lastly data stay.</p>
        <button class="btn ghost danger small" data-action="accountDeleteData">Delete Habit Lab data</button></div>
      <div style="margin-top:16px"><strong>Delete account and all data</strong>
        <p class="muted" style="font-size:var(--text-sm);margin:4px 0 8px">Removes your Habit Network login and the data of Habit Lab and Lastly. You can’t log in to either app with it again.</p>
        <button class="btn ghost danger small" data-action="accountDeleteAccount">Delete account and all data</button></div></details>`;
}

function newPassword() {
  return `<header class="page-head"><div><div class="eyebrow">Habit Network account</div><h1>Choose a new password</h1></div></header>
    <form class="card" data-form="accountNewPassword"><label class="field"><span>New password <span class="hint">at least 8 characters</span></span><input type="password" name="password" required minlength="8" autocomplete="new-password"></label>
      <button class="btn primary block">Save password</button></form>`;
}

export default {
  render(state, params = []) {
    const me = account.current();
    if (params[0] === 'new-password' && me) return newPassword();
    return me ? loggedIn(state, me) : loggedOut(state);
  },
  actions: {
    accountMode(el, ev, ctx) {
      sent = '';
      // A supporter's way in keeps its step in the address, so Back and a reload land on the same one.
      if (supporterPath()) return ctx.go(el.dataset.m === 'signup' ? '#/account/supporter' : `#/account/supporter/${el.dataset.m}`);
      mode = el.dataset.m;
      ctx.rerender();
    },
    async accountSubmit(form, ev, ctx, data) {
      const email = String(data.email || '').trim();
      const password = String(data.password || '');
      const sup = supporterPath();
      const name = String(data.name || '').trim().slice(0, 40);
      if (!email || !password || busy || (sup === 'signup' && !name)) return;
      typedEmail = email;
      if (name) typedName = name;
      busy = true;
      ctx.rerender();
      try {
        if ((sup || mode) === 'signup') {
          const r = await account.signUp(email, password, sup ? { name, follow: support.pending() } : null);
          if (r.confirm) sent = 'confirm';
        } else await account.logIn(email, password);
      } catch (e) {
        busy = false;
        ctx.rerender();
        return ctx.toast(e.message);
      }
      busy = false;
      if (account.current()) return afterLogin(ctx, { supporter: !!sup, name });
      ctx.rerender();
    },
    /** A supporter changes the name the people they support see. */
    async accountName(form, ev, ctx, data) {
      const name = String(data.name || '').trim().slice(0, 40);
      if (!name || busy) return;
      busy = true;
      ctx.update((st) => {
        st.supporter = { ...(st.supporter || {}), name };
        return st;
      }, { quiet: true });
      try {
        await account.setAbout({ role: 'supporter', name });
        for (const p of support.list() || []) await support.follow(p.id, name);
        ctx.toast('Saved — that’s the name they’ll see.');
      } catch (e) {
        ctx.toast(`Saved on this phone, but couldn’t update it everywhere: ${e.message}`);
      }
      busy = false;
      ctx.rerender();
    },
    async accountForgot(form, ev, ctx, data) {
      busy = true;
      try {
        await account.resetPassword(String(data.email || '').trim());
        sent = 'reset';
      } catch (e) {
        ctx.toast(e.message);
      }
      busy = false;
      ctx.rerender();
    },
    async accountNewPassword(form, ev, ctx, data) {
      try {
        await account.setPassword(String(data.password || ''));
        ctx.toast('New password saved.');
        afterLogin(ctx);
      } catch (e) {
        ctx.toast(e.message);
      }
    },
    async accountSync(el, ev, ctx) {
      busy = true;
      ctx.rerender();
      try {
        const outcome = await account.syncNow(ctx);
        if (!ctx.state.profile) ctx.toast('Nothing saved in your account yet — log in in the app on your phone first.');
        else if (outcome === 'restored') {
          ctx.toast(MESSAGES.restored);
          busy = false;
          return ctx.go('#/today');
        } else ctx.toast(outcome === 'merged' ? MESSAGES.merged : 'Saved to your account.');
      } catch (e) {
        ctx.toast(e.message);
      }
      busy = false;
      ctx.rerender();
    },
    async accountLogout(el, ev, ctx) {
      const only = !ctx.state.profile; // a supporter's account with no plan: nothing of theirs is on this phone
      if (!(await ctx.confirm(only ? 'Log out on this phone? You keep supporting the same people — log in again to see them.' : 'Log out on this phone? Your progress stays here and in your account.', { ok: 'Log out' }))) return;
      await account.logOut();
      support.forget();
      mode = 'login';
      ctx.toast('Logged out');
      if (only && ctx.state.supporter) {
        ctx.update((st) => {
          delete st.supporter;
          return st;
        }, { quiet: true, render: false });
        return ctx.go('#/start');
      }
      ctx.rerender();
    },
    async accountDeleteData(el, ev, ctx) {
      if (!(await ctx.confirm('Delete your Habit Lab data from this phone and your account? Your login and Lastly stay. This can’t be undone.', { ok: 'Delete Habit Lab data', danger: true }))) return;
      try {
        await account.deleteCloudCopy();
      } catch (e) {
        return ctx.toast(e.message);
      }
      support.forget();
      store.clearAll();
      ctx.set(store.emptyState(), { render: false });
      store.clearAll();
      ctx.toast('Your Habit Lab data is deleted. You’re still logged in.');
      ctx.go('#/start');
    },
    async accountDeleteAccount(el, ev, ctx) {
      if (!(await ctx.confirm('Delete your Habit Network account? Your login and the data of Habit Lab and Lastly are removed. This can’t be undone.', { ok: 'Delete account', danger: true }))) return;
      try {
        const outcome = await account.deleteAccount();
        if (outcome === 'ownsSpaces') return ctx.toast('You own shared spaces in Lastly with other members. Hand them over or delete them in Lastly first.');
      } catch (e) {
        return ctx.toast(e.message);
      }
      support.forget();
      store.clearAll();
      ctx.set(store.emptyState(), { render: false });
      store.clearAll();
      ctx.toast('Your account is deleted.');
      ctx.go('#/start');
    },
  },
};
