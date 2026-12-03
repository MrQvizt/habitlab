// Craving check-in: question choice, branching, scoring and advice. node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRIVERS, buildQuiz, followUp, score, result } from '../js/data/craving-quiz.js';
import { S } from '../js/data/learn.js';

// A small seeded random so runs are repeatable.
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

test('every quiz asks hunger and stress, a few others, then offers the rest as taps', () => {
  for (let k = 1; k < 40; k++) {
    const steps = buildQuiz({ profile: { sex: 'female' } }, seeded(k));
    const asked = steps.filter((s) => s.id).map((s) => s.id);
    assert.ok(asked.includes('hunger') && asked.includes('stress'));
    assert.ok(asked.indexOf('hunger') <= 1, 'hunger comes early');
    assert.ok(asked.length >= 5 && asked.length <= 6);
    const chips = steps.at(-1).kind === 'chips' ? steps.at(-1).ids : [];
    assert.deepEqual([...asked, ...chips].sort(), Object.keys(DRIVERS).sort(), 'every driver is asked or offered once');
  }
});

test('the cycle question is left out for men', () => {
  for (let k = 1; k < 20; k++) {
    const steps = buildQuiz({ profile: { sex: 'male' } }, seeded(k));
    assert.ok(!JSON.stringify(steps).includes('cycle'));
  }
});

test('the quiz differs from one time to the next', () => {
  const runs = new Set(Array.from({ length: 12 }, (_, k) => JSON.stringify(buildQuiz({}, seeded(k + 3)))));
  assert.ok(runs.size >= 10, `only ${runs.size} different quizzes in 12`);
});

test('a high answer leads to a follow-up; a low one does not', () => {
  assert.equal(followUp('hunger', 8).kind, 'follow');
  assert.equal(followUp('hunger', 5), null);
  assert.equal(followUp('bored', 9), null, 'boredom has no follow-up');
});

test('scoring: follow-ups nudge, ticked chips count as 6, scores stay 0–10', () => {
  const r = score({ hunger: { value: 9, follow: 3 }, stress: { value: 4 }, bored: { chip: true }, tired: { value: 7, follow: 0 } });
  assert.deepEqual(r, [{ id: 'hunger', v: 10 }, { id: 'bored', v: 6 }, { id: 'tired', v: 5 }, { id: 'stress', v: 4 }]);
});

test('result names the top driver and suggests up to three different things', () => {
  for (let k = 1; k < 20; k++) {
    const res = result({ stress: { value: 9 }, hunger: { value: 2 }, sad: { value: 8 } }, seeded(k));
    assert.equal(res.main, 'stress');
    assert.equal(res.second, 'sad');
    assert.ok(res.actions.length >= 2 && res.actions.length <= 3);
    assert.equal(new Set(res.actions.map((a) => a.text)).size, res.actions.length);
    assert.ok(DRIVERS.stress.facts.includes(res.fact));
  }
});

test('ate recently but feels hungry: says it is more likely a craving', () => {
  const res = result({ hunger: { value: 10, follow: 0 }, stress: { value: 2 } }, seeded(5));
  assert.equal(res.main, 'hunger');
  assert.match(res.headline, /more likely a craving/);
});

test('nothing high: a passing craving, ride it out', () => {
  const res = result({ hunger: { value: 3 }, stress: { value: 4 } }, seeded(2));
  assert.equal(res.main, null);
  assert.ok(res.actions.some((a) => a.tool === 'surf'));
});

test('every driver cites sources that exist, and no food is named anywhere', () => {
  const food = /chocolate|pizza|sweets|crisps|chips|soda|cake|burger|cookie|biscuit|ice cream|candy|fries/i;
  for (const [id, d] of Object.entries(DRIVERS)) {
    for (const s of d.src) assert.ok(S[s], `${id}: unknown source ${s}`);
    assert.ok(!food.test(JSON.stringify(d)), `${id} names a food`);
    assert.ok(d.ask.length && d.headline.length && d.facts.length && d.actions.length);
  }
});
