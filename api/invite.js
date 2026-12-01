// The address behind a shared link: /j/<id> (see the rewrite in vercel.json, written by tools/build.mjs).
// Chat apps (WhatsApp, Messenger, iMessage, Slack …) fetch a link to draw its preview, read only the
// <meta> tags of what comes back, and never see the part of an address after "#". So a shared link
// points here: this answers with a small page whose tags say who is asking for support, and sends
// anyone who actually opens it on to the invitation in the app (#/join/<id>).
// The first name is the one the person typed when they made the link — the same name the invitation
// shows to whoever has the link.
import { SUPABASE_URL, PUBLISHABLE_KEY, SHARE_BASE } from '../js/config.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const isLinkId = (id) => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/** The words of the preview. Without a name (the link is no longer shared, or the lookup failed) they stay general. */
export function inviteText(name) {
  const n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  return n
    ? { title: `${n} has asked for your support`, description: `${n} is making some healthy changes — and it’s so much easier with someone in their corner. Join a walk, send a few kind words, and see how it’s going.` }
    : { title: 'You’ve been asked for your support', description: 'Someone is making some healthy changes — and it’s so much easier with a friend in their corner. Join a walk, send a few kind words, and see how it’s going.' };
}

/** The page: tags for the preview, and the way on to the invitation for a person. No script (the site's policy allows none here). */
export function inviteHtml(id, name, base = SHARE_BASE) {
  const { title, description } = inviteText(name);
  const go = `/#/join/${id}`;
  const image = `${base}icons/invite.jpg`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)} · Habit Lab</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#1f7a5c">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Habit Lab">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(base)}j/${esc(id)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A waving hand: be in their corner, with Habit Lab">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<meta http-equiv="refresh" content="0; url=${esc(go)}">
<link rel="icon" href="/icons/icon.svg" type="image/svg+xml">
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f5f4ef; color: #17211d; font: 17px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
  main { max-width: 30rem; padding: 2rem 1.25rem; }
  h1 { font-size: 1.7rem; line-height: 1.15; margin: .4rem 0 .6rem; }
  p { margin: 0 0 1.2rem; color: #47544e; }
  a { display: inline-block; padding: .8rem 1.4rem; border-radius: 999px; background: #1b6e52; color: #fff; font-weight: 700; text-decoration: none; }
  .wave { font-size: 2.4rem; }
  @media (prefers-color-scheme: dark) { body { background: #111614; color: #e9efeb; } p { color: #b7c2bc; } a { background: #5cc79e; color: #0b1712; } }
</style>
</head>
<body>
<main>
  <div class="wave" aria-hidden="true">👋</div>
  <h1>${esc(title)}</h1>
  <p>${esc(description)}</p>
  <a href="${esc(go)}">Open the invitation</a>
</main>
</body>
</html>
`;
}

/** The first name behind a link, or '' (asked of the same public function the invitation itself uses). */
export async function hostName(id, fetchFn = fetch) {
  try {
    const res = await fetchFn(`${SUPABASE_URL}/rest/v1/rpc/hl_calendar`, {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_id: id }),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return '';
    const cal = await res.json();
    return typeof cal?.name === 'string' ? cal.name : '';
  } catch (e) {
    return ''; // the preview is still worth having without the name
  }
}

export default async function handler(req, res) {
  const id = String(req.query?.id ?? new URL(req.url || '/', 'http://x').searchParams.get('id') ?? '');
  if (!isLinkId(id)) {
    res.statusCode = 302;
    res.setHeader('Location', '/');
    res.end();
    return;
  }
  const html = inviteHtml(id.toLowerCase(), await hostName(id.toLowerCase()));
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Shared for a couple of minutes: opening a link stays quick, and a changed name or a stopped link shows soon.
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=120');
  res.end(html);
}
