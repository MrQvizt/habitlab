// Craving check-in: a short quiz that looks for what's really behind a craving, then suggests
// something that fits. Each driver below is one with good evidence that it sets off cravings or
// eating without hunger; the suggestion for each is what the research says helps.
//
// - Hunger vs craving: hunger builds slowly and any food would do; a craving comes on fast and
//   wants something specific (Hill 2007). Protein and fibre keep you full longest (Leidy 2015).
// - Thirst: drinking water before meals helped people eat less and lose more weight (Dennis 2010).
// - Stress: raises cortisol and pushes people towards high-fat, high-sugar food (Adam & Epel 2007).
// - Low mood and strong feelings: the commonest reason for eating without hunger (Macht 2008);
//   putting a feeling into words calms the brain's alarm response (Lieberman 2007).
// - Boredom: people eat more when bored, to escape the feeling (Moynihan 2015).
// - Short sleep: shifts hunger hormones (Spiegel 2004) and makes the brain's reward areas react
//   more to high-calorie food (Greer 2013).
// - Cues: seeing or smelling food, or an ad, sets off cravings that predict eating
//   (Boswell & Kober 2016).
// - Habit: a time or place you usually snack becomes the cue; if-then plans break the link
//   (Adriaanse 2011).
// - Menstrual cycle: appetite and intake rise a little before a period (Davidsen 2007).
//
// To feel fresh each time, every question has several wordings, only some drivers are asked
// (the rest are offered as quick taps at the end), the order changes, a high answer can lead
// to a follow-up question, and the facts and suggestions are drawn from several of each.
// No food is ever named.

/** Suggestions. `tool` starts that SOS tool; `href` opens a screen; otherwise it's a plain idea. */
const A = {
  breathe: { tool: 'breathe', text: 'Slow breathing with a calm voice, 1 minute' },
  eyes: { tool: 'eyes', text: 'One minute, eyes closed, with the sound of waves' },
  walk: { tool: 'walk', text: 'A brisk 10-minute walk' },
  water: { tool: 'water', text: 'Drink a full glass of water, slowly' },
  puzzle: { tool: 'puzzle', text: 'A 3-minute tile puzzle to fill your mind’s eye' },
  game: { tool: 'sort', text: 'Catch your reasons, the 2-minute game' },
  surf: { tool: 'surf', text: 'Surf the urge: watch it rise and fall' },
  meals: { href: '#/meals', text: 'Have the next snack or meal from your plan' },
};

export const DRIVERS = {
  hunger: {
    label: 'Hunger',
    emoji: '🍽️',
    ask: ['How hungry is your stomach right now?', 'If any plain, filling food were in front of you, how much would you want it?', 'How empty does your stomach feel?'],
    low: 'Not at all',
    high: 'Very',
    core: true,
    follow: {
      ask: 'When did you last eat a proper meal?',
      options: [['Under 2 hours ago', -3], ['2–4 hours ago', 0], ['More than 4 hours ago', 3], ['I’ve barely eaten today', 4]],
    },
    headline: ['It looks like your body actually needs food.', 'This might be real hunger, not just a craving.', 'Your tank looks low.'],
    facts: ['Real hunger builds slowly and almost any food would do. A craving arrives fast and wants one particular thing.', 'Protein and fibre keep you full the longest, so a snack with both settles hunger better than something quick.', 'Going long without eating makes the pull towards quick, rich food stronger. Eating on time is a craving-prevention tool.'],
    actions: [A.meals, A.water],
    src: ['hillcrave', 'leidy'],
  },
  thirst: {
    label: 'Thirst',
    emoji: '💧',
    ask: ['How long since you last drank something?'],
    choice: [['Within the last hour', 1], ['A couple of hours', 5], ['Can’t remember', 8]],
    headline: ['You might be thirsty.', 'Your body could do with some water.'],
    facts: ['Thirst and hunger can feel alike. In a 12-week trial, people who drank water before meals ate less and lost more weight.'],
    actions: [A.water, A.walk],
    src: ['water'],
  },
  stress: {
    label: 'Stress',
    emoji: '😣',
    ask: ['How stressed or tense do you feel?', 'How much pressure are you under right now?', 'How wound up does your body feel?'],
    low: 'Calm',
    high: 'Very stressed',
    core: true,
    follow: {
      ask: 'Is the stress about something you can do something about today?',
      options: [['Yes, there’s a next step', 0], ['Not really', 1], ['I don’t know', 0]],
      key: 'actionable',
    },
    headline: ['Stress seems to be the loudest thing right now.', 'You sound under pressure.', 'Your stress level is high.'],
    facts: ['Stress raises cortisol, and stressed people reach for richer, sweeter food. It’s your brain looking for quick comfort, not your body needing fuel.', 'A craving under stress is often a request for relief. Breathing slowly or moving gives relief without the after-effects.', 'A short brisk walk lowers both stress and cravings, during the walk and for a while after.'],
    actions: [A.breathe, A.walk, { text: 'Write down the one thing stressing you most, and the smallest next step' }],
    src: ['stress', 'walkcrave'],
  },
  sad: {
    label: 'Low mood',
    emoji: '😔',
    ask: ['How low or sad do you feel?', 'How heavy does your mood feel right now?', 'How down are you today?'],
    low: 'Fine',
    high: 'Very low',
    follow: {
      ask: 'Do you feel lonely, too?',
      options: [['Yes', 2], ['A bit', 1], ['No', 0]],
    },
    headline: ['Your mood seems low right now.', 'It sounds like you’re feeling down.', 'Something is weighing on you.'],
    facts: ['Low mood is one of the commonest reasons people eat when they aren’t hungry. Food gives a short lift, then the feeling comes back.', 'Being kind to yourself after a hard moment, the way you would to a friend, helps you get back on track faster than being strict.', 'Connection is one of the strongest mood lifters there is. Even a short message counts.'],
    actions: [{ text: 'Message or call someone you like, even just to say hi' }, A.eyes, { text: 'Step outside for some daylight for five minutes' }],
    src: ['emotions'],
  },
  stirred: {
    label: 'Stirred-up feelings',
    emoji: '🌪️',
    ask: ['Did someone or something stir up a strong feeling in you today?', 'How much is a feeling like anger, hurt or worry buzzing in you?', 'How churned up do you feel inside?'],
    low: 'Not at all',
    high: 'Very much',
    follow: {
      ask: 'Which word fits best?',
      options: [['Angry', 0], ['Hurt', 0], ['Worried', 0], ['Embarrassed', 0], ['Something else', 0]],
      key: 'feeling',
    },
    headline: ['A strong feeling seems to be driving this.', 'Something stirred you up.', 'There’s a big feeling in the way.'],
    facts: ['Putting a feeling into words (“I feel angry”) calms the brain’s alarm centre. Naming it really does take some of the heat out.', 'Eating to calm a feeling works for a few minutes. Naming the feeling and letting it move through works for longer.'],
    actions: [{ text: 'Say it or write it: “I feel ___ because ___.”' }, A.breathe, A.surf],
    src: ['labeling', 'emotions'],
  },
  bored: {
    label: 'Boredom',
    emoji: '🥱',
    ask: ['How bored are you right now?', 'How restless or under-occupied do you feel?', 'Is there a “nothing to do” feeling?'],
    low: 'Busy',
    high: 'Very bored',
    headline: ['Boredom looks like the main trigger.', 'You might just be under-stimulated.', 'This one smells like boredom.'],
    facts: ['People eat more when they’re bored, partly to escape the empty feeling. Something absorbing works better than food.', 'Tasks that use your mind’s eye, like a visual puzzle, crowd out the pictures a craving runs on.'],
    actions: [A.puzzle, A.game, { text: 'Pick one 10-minute task you’ve been putting off and start it' }],
    src: ['boredom', 'skorka'],
  },
  tired: {
    label: 'Tiredness',
    emoji: '😴',
    ask: ['How tired are you?', 'How much energy do you have right now? (10 = none at all)', 'How heavy are your eyelids?'],
    low: 'Wide awake',
    high: 'Exhausted',
    follow: {
      ask: 'How did you sleep last night?',
      options: [['Well', -2], ['Okay', 0], ['Badly or too little', 3]],
    },
    headline: ['Tiredness could be behind this.', 'Your body may want rest, not food.', 'Low energy is talking.'],
    facts: ['After a short night, the brain’s reward areas react more strongly to high-calorie foods, and hunger hormones shift towards wanting more.', 'When you’re tired, the craving is often for energy. A rest, fresh air or water can give some of that back.'],
    actions: [{ text: 'Rest for 10 minutes: lie down or close your eyes' }, A.eyes, { text: 'Plan an early night tonight' }],
    src: ['sleepbrain', 'sleephormones'],
  },
  cue: {
    label: 'Something you saw',
    emoji: '👀',
    ask: ['Did you just see, smell or hear about something tasty?', 'How much did something around you (an ad, a smell, someone eating) set this off?'],
    low: 'No',
    high: 'Yes, clearly',
    headline: ['Something around you probably set this off.', 'This craving likely came from a cue.', 'Your surroundings started this one.'],
    facts: ['Seeing or smelling food, or even an ad, sets off a real craving. It’s a reflex, not a sign you need anything.', 'Cue cravings fade fastest when the cue is gone. Out of sight really helps.'],
    actions: [{ text: 'Move away from it: another room, or put it out of sight' }, A.puzzle, A.walk],
    src: ['cues'],
  },
  habit: {
    label: 'Habit',
    emoji: '🔁',
    ask: ['Is this a time or place where you usually snack?', 'How much does this feel like routine rather than a need?'],
    low: 'Not at all',
    high: 'Totally',
    headline: ['This looks like a habit more than a need.', 'Your routine may be talking.', 'It’s “that time” again, it seems.'],
    facts: ['If you often snack at a certain time or place, your brain learns to expect it, and the craving shows up on cue.', 'An if-then plan (“If it’s 3 pm, then I go for a short walk”) breaks the habit link better than willpower.'],
    actions: [A.surf, { text: 'Make an if-then plan: “If it’s this time again, then I’ll ___.”' }, A.walk],
    src: ['habits'],
  },
  cycle: {
    label: 'Your cycle',
    emoji: '🌙',
    ask: ['Is your period due in the next week or so?'],
    choice: [['Yes', 7], ['Not sure', 3], ['No, or not relevant', 0]],
    female: true,
    headline: ['Your cycle may be part of this.', 'It could be that time of the month.'],
    facts: ['Many women get stronger cravings in the days before their period, and appetite rises a little then. It’s physiology, not weakness.'],
    actions: [A.meals, A.eyes, { text: 'Be extra kind to yourself today' }],
    src: ['cycle'],
  },
};

const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length) % arr.length];
const shuffle = (arr, rnd) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/**
 * This time's questions: the core ones (hunger, stress), three or four others in a random order,
 * then quick taps for the rest. Each question gets one of its wordings.
 */
export function buildQuiz(state = {}, rnd = Math.random) {
  const female = state.profile?.sex !== 'male';
  const ids = Object.keys(DRIVERS).filter((id) => !DRIVERS[id].female || female);
  const core = ids.filter((id) => DRIVERS[id].core);
  const rest = shuffle(ids.filter((id) => !DRIVERS[id].core), rnd);
  const n = 3 + Math.floor(rnd() * 2);
  const asked = shuffle([...core, ...rest.slice(0, n)], rnd);
  // Hunger first or second: it's the one to rule in or out early.
  const h = asked.indexOf('hunger');
  if (h > 1) [asked[h], asked[1]] = [asked[1], asked[h]];
  const steps = asked.map((id) => ({ id, kind: DRIVERS[id].choice ? 'choice' : 'scale', text: pick(DRIVERS[id].ask, rnd) }));
  const extra = rest.slice(n);
  if (extra.length) steps.push({ kind: 'chips', ids: extra, text: pick(['Anything else going on?', 'Any of these, too?', 'Last one: do any of these fit?'], rnd) });
  return steps;
}

/** The follow-up for a driver, if its answer is high enough to ask it. */
export function followUp(id, value) {
  const f = DRIVERS[id]?.follow;
  return f && value >= 6 ? { id, kind: 'follow', text: f.ask, options: f.options } : null;
}

/**
 * Scores 0–10 per driver from the answers: { [id]: { value, follow?: index, chip?: true } }.
 * A follow-up nudges the score; a chip ticked at the end counts as a 6.
 */
export function score(answers = {}) {
  const out = [];
  for (const [id, a] of Object.entries(answers)) {
    const d = DRIVERS[id];
    if (!d) continue;
    let v = a.chip ? 6 : Number(a.value) || 0;
    if (a.follow != null && d.follow?.options[a.follow]) v += d.follow.options[a.follow][1];
    out.push({ id, v: Math.max(0, Math.min(10, v)) });
  }
  return out.sort((a, b) => b.v - a.v);
}

/**
 * What to tell you: the top driver (and a close second), one fact for each, and two or three
 * suggestions. Nothing high → it's probably a passing craving; surf it or play.
 */
export function result(answers, rnd = Math.random) {
  const ranked = score(answers);
  const top = ranked.filter((r) => r.v >= 6);
  if (!top.length) {
    return {
      ranked,
      main: null,
      headline: pick(['Nothing big stands out.', 'No clear trigger this time.', 'Your body and mood look fairly steady.'], rnd),
      fact: pick(['That usually means a passing craving. Cravings rise, peak and fade within minutes, even if you do nothing.', 'A craving with no clear cause is like a wave: it builds, peaks and falls. You only have to ride it out.'], rnd),
      actions: [A.surf, A.game, A.water],
    };
  }
  const main = top[0];
  const second = top[1] && main.v - top[1].v <= 2 ? top[1] : null;
  const d = DRIVERS[main.id];
  const seen = new Set();
  const actions = [];
  for (const x of [...shuffle(d.actions, rnd), ...(second ? shuffle(DRIVERS[second.id].actions, rnd) : [])]) {
    const k = x.tool || x.href || x.text;
    if (seen.has(k)) continue;
    seen.add(k);
    actions.push(x);
    if (actions.length === 3) break;
  }
  // Recent meal + hungry feeling: say plainly it's probably a craving.
  const ateRecently = main.id === 'hunger' && answers.hunger?.follow === 0;
  return {
    ranked,
    main: main.id,
    second: second?.id || null,
    headline: ateRecently ? 'You ate recently, so this is more likely a craving than hunger.' : pick(d.headline, rnd),
    fact: pick(d.facts, rnd),
    secondFact: second ? pick(DRIVERS[second.id].facts, rnd) : null,
    actions,
    src: [...d.src, ...(second ? DRIVERS[second.id].src : [])],
  };
}
