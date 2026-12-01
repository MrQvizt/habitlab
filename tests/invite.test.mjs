// A shared link's preview (api/invite.js): the words chat apps show, the page behind /j/<id>, and
// the way it sends a person on to the invitation. No network: the lookup of the name is stubbed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler, { inviteHtml, inviteText, isLinkId, hostName } from '../api/invite.js';
import { shareLink } from '../js/share.js';
import { linkId } from '../js/engine/support.js';
import { SHARE_BASE, SUPABASE_URL } from '../js/config.js';

const ID = '0a1b2c3d-1111-4111-8111-abcdefabcdef';

/** Run the handler like the server would, with the name lookup answering `answer` (or failing). */
async function call(url, answer) {
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (u, opts) => {
    asked.push({ url: String(u), body: JSON.parse(opts.body), method: opts.method, key: opts.headers.apikey });
    if (answer instanceof Error) throw answer;
    return { ok: answer !== 'down', json: async () => answer };
  };
  const res = { headers: {}, statusCode: 0, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b = '') { this.body = b; } };
  try {
    await handler({ url, query: Object.fromEntries(new URL(url, 'http://x').searchParams) }, res);
  } finally {
    globalThis.fetch = real;
  }
  return { res, asked };
}

test('the preview says who is asking for support', () => {
  assert.deepEqual(inviteText('Adam').title, 'Adam has asked for your support');
  assert.match(inviteText('Adam').description, /^Adam is making some healthy changes/);
  assert.equal(inviteText('  Anna   Maria  ').title, 'Anna Maria has asked for your support');
  assert.equal(inviteText('x'.repeat(90)).title, `${'x'.repeat(40)} has asked for your support`);
  for (const none of ['', '   ', null, undefined, 7, {}]) assert.equal(inviteText(none).title, 'You’ve been asked for your support', 'without a name the words stay general');
});

test('the page has the tags chat apps read, and sends a person on to the invitation', () => {
  const html = inviteHtml(ID, 'Adam');
  for (const tag of [
    '<meta property="og:title" content="Adam has asked for your support">',
    `<meta property="og:url" content="${SHARE_BASE}j/${ID}">`,
    `<meta property="og:image" content="${SHARE_BASE}icons/invite.jpg">`,
    '<meta property="og:image:width" content="1200">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta http-equiv="refresh" content="0; url=/#/join/${ID}">`,
    '<meta name="robots" content="noindex">',
  ]) assert.ok(html.includes(tag), `missing: ${tag}`);
  assert.match(html, /<meta property="og:description" content="Adam is making some healthy changes[^"]+">/);
  assert.ok(html.includes(`<a href="/#/join/${ID}">Open the invitation</a>`), 'a link, for when the page doesn’t move on by itself');
  assert.ok(!/<script/i.test(html), 'no script: the site’s policy allows none on this page');
  assert.ok(readFileSync(new URL('../icons/invite.jpg', import.meta.url)).length < 300 * 1024, 'the picture is light enough for chat apps to show');
});

test('a name is shown as text, whatever it holds', () => {
  const html = inviteHtml(ID, '"><script>alert(1)</script><img src=x onerror=alert(1)>');
  assert.ok(!/<script|<img/i.test(html), 'markup in a name is not markup on the page');
  assert.ok(html.includes('&quot;&gt;&lt;script&gt;'), 'it is escaped instead');
});

test('opening a shared link: the name is looked up and the page comes back', async () => {
  const { res, asked } = await call(`/api/invite?id=${ID.toUpperCase()}`, { name: 'Adam', events: [] });
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['content-type'], /^text\/html/);
  assert.match(res.headers['cache-control'], /s-maxage=120/);
  assert.ok(res.body.includes('<meta property="og:title" content="Adam has asked for your support">'));
  assert.ok(res.body.includes(`url=/#/join/${ID}`), 'the id is used in lower case');
  assert.deepEqual(asked, [{ url: `${SUPABASE_URL}/rest/v1/rpc/hl_calendar`, body: { p_id: ID }, method: 'POST', key: asked[0].key }], 'one question to the service: whose link is this');
});

test('a link that is no longer shared, or a service that doesn’t answer, still gives a preview', async () => {
  for (const answer of [null, 'down', new Error('offline'), { name: 42 }]) {
    const { res } = await call(`/api/invite?id=${ID}`, answer);
    assert.equal(res.statusCode, 200);
    assert.ok(res.body.includes('<meta property="og:title" content="You’ve been asked for your support">'), `general words for ${String(answer)}`);
    assert.ok(res.body.includes(`url=/#/join/${ID}`), 'and the invitation page explains the rest');
  }
  assert.equal(await hostName(ID, async () => { throw new Error('x'); }), '');
});

test('anything that isn’t a link id goes to the front page without asking the service', async () => {
  for (const bad of ['', 'abc', `${ID}0`, '../../etc/passwd', '<script>']) {
    const { res, asked } = await call(`/api/invite?id=${encodeURIComponent(bad)}`, { name: 'Adam' });
    assert.equal(res.statusCode, 302);
    assert.equal(res.headers.location, '/');
    assert.equal(asked.length, 0);
    assert.equal(isLinkId(bad), false);
  }
  assert.equal(isLinkId(ID), true);
});

test('the link people share is the one with a preview, and the site routes it', () => {
  const link = shareLink({ share: { id: ID } });
  assert.equal(link, `${SHARE_BASE}j/${ID}`);
  assert.equal(linkId(link), ID, 'pasting it into "Add someone" still finds the person');
  assert.equal(linkId(`${SHARE_BASE}#/join/${ID}`), ID, 'and so does a link from before');
  assert.equal(shareLink({}), '');
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.deepEqual(vercel.rewrites, [{ source: '/j/:id', destination: '/api/invite?id=:id' }]);
});
