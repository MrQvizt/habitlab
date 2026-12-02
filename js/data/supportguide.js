// "How to support": a guide for the family and friends of someone who is working on their weight —
// what to say, what to leave unsaid, and how to help them keep going. Written by the app's owner
// from the research listed at the end (SOURCES); shown to supporters from their page
// (js/views/supportguide.js), and readable by anyone with the address.
//
// Blocks: { p } a paragraph · { quote } words to say, set large · { list: [[lead, text]] } points
// with a bold lead (lead may be '') · { say: title, lines } things to say out loud ·
// { swaps: [[don't say, why it hurts, try instead]] } (written with their own quotation marks:
// some of the "try instead" are things to do, not to say) · { send: title, lines, note } messages
// to send, each with a button that puts it in a cheer.

export const GUIDE_TITLE = 'How to support';

export const GUIDE_LEAD = [
  'Someone you love is working on their weight and has asked you to be on their side. You cannot do it for them. What you say and do can still make it a good deal easier, or a good deal harder.',
  'This guide is about the mental side as much as the practical one: what to say, what to leave unsaid, and how to help someone keep going.',
];

export const GUIDE = [
  {
    id: 'ask', title: 'Start by asking', short: 'Ask first',
    blocks: [
      { p: 'The most useful thing you can do is ask one question and then listen:' },
      { quote: 'What would actually help you right now?' },
      { p: 'People want different things. Some want a cheerleader, some want company on a walk, some want you to say nothing unless they bring it up. Offer the choice out loud:' },
      { say: '', lines: ['Do you want me to check in, or wait until you tell me?', 'Do you want ideas, or do you just want me to listen?', 'Is there anything I do that makes it harder?'] },
      { p: 'Ask again every few weeks. What helps in week one is often different from what helps in month four.' },
    ],
  },
  {
    id: 'attitude', title: 'The attitude that helps', short: 'Attitude',
    blocks: [
      { list: [
        ['It is their project.', 'You are support crew. They choose the plan, the pace and what counts as progress.'],
        ['Weight is not a willpower test.', 'Appetite, sleep, stress, medication, genetics and money all play a part. If it were only about trying harder, it would already be done.'],
        ['Progress is not a straight line.', 'Plateaus and bad weeks are part of it. They are not signs it has failed.'],
        ['Your love is not on the scale.', 'Say so in words. They should never have to wonder whether you would think less of them if the number went up.'],
      ] },
    ],
  },
  {
    id: 'say', title: 'What to say', short: 'What to say',
    blocks: [
      { say: 'Notice effort and actions, not the number.', lines: ['You went for your walk even though it was raining. That takes something.', 'You’ve logged your meals every day this week. That’s consistency.', 'I saw you cooked instead of ordering in. How was it?'] },
      { say: 'Name their strength.', lines: ['You are stronger than you think. You have kept this up for three weeks.', 'You did something for yourself today. That’s great.'] },
      { say: 'When they share a win, let them own it.', lines: ['That’s brilliant. How does it feel?', 'What made the difference this time?'] },
      { say: 'After a hard day.', lines: ['One day doesn’t undo the work you’ve done.', 'That sounds like a rough one. Do you want to talk about it, or do you want a distraction?', 'What would make tomorrow a bit easier?'] },
      { say: 'Before giving advice, ask.', lines: ['Can I share something I read, or would you rather I didn’t?'] },
      { say: 'Remind them it is unconditional.', lines: ['I’m proud of you, and I’d love you exactly the same either way.'] },
    ],
  },
  {
    id: 'dont-say', title: 'What not to say', short: 'What not to say',
    blocks: [
      { swaps: [
        ['“Should you be eating that?”', 'It turns you into the food police. People respond by hiding what they eat.', 'Say nothing. It is their plate.'],
        ['“You’ve been so good today” or “That’s a bad food”', 'It makes food a moral test, so a slip feels like a character flaw.', '“How are you feeling about today?”'],
        ['“Just eat less and move more”', 'It makes a hard thing sound easy, which makes them feel stupid for struggling.', '“What’s the hardest part right now?”'],
        ['“One won’t hurt” or “You deserve a treat”', 'It asks them to choose between their goal and your feelings.', '“What would you like?” and accept the answer.'],
        ['“How much have you lost?”', 'It makes the number the point, and makes a slow week feel like failing you.', '“How’s it going for you?”'],
        ['“Remember what happened last time?”', 'Past attempts are not evidence against this one.', '“What’s different this time?”'],
        ['“You look so much better now”', 'It tells them they did not look acceptable before, and adds fear of going back.', '“You seem to have more energy lately.”'],
        ['“My colleague lost 20 kilos doing…”', 'Comparison and unasked-for methods feel like criticism.', 'Wait until they ask.'],
        ['“I’m only saying this because I care about your health”', 'They already know. A lecture adds shame, and shame tends to go with more comfort eating.', '“I’m on your side, whatever you decide.”'],
      ] },
    ],
  },
  {
    id: 'messages', title: 'Messages you can send', short: 'Messages',
    blocks: [
      { p: 'A short text can carry someone through a hard afternoon. Keep it specific, keep it free of conditions, and do not expect a reply.' },
      { send: 'In the morning', lines: ['Thinking of you today. You’ve got this.', 'Whatever today looks like, I’m in your corner.'] },
      { send: 'After they did something', lines: ['Saw you got your walk in. Proud of you.', 'Three days in a row. You’re building something.'] },
      { send: 'On a rough day', lines: ['Bad days happen. It doesn’t erase anything. Tomorrow is a new one.', 'You don’t have to be perfect. You just have to keep going.'] },
      { send: 'At a milestone', lines: ['A month of showing up. I hope you’re proud of yourself. I am.'] },
      { send: 'Nothing to do with weight at all', lines: ['Saw this and thought of you.'], note: 'Send a photo, a joke or a song.' },
      { p: 'That last kind matters most. If every message is about weight, the relationship starts to feel like a progress review.' },
    ],
  },
  {
    id: 'mindset', title: 'Helping the mindset shift', short: 'Mindset',
    blocks: [
      { p: 'You are not their coach, and trying to be one usually backfires. These are things a supporter can do that help someone change how they think.' },
      { list: [
        ['Reflect their own reasons back to them.', 'If they once said “I want to play football with the kids without getting out of breath,” remind them of that in their words. Their reasons work better than yours.'],
        ['Talk about who they are becoming.', '“You’re someone who shows up for yourself now” lasts longer than praise for a result.'],
        ['Help break all-or-nothing thinking.', 'After a slip, “It’s one meal, not the whole week” stops a bad hour becoming a bad month.'],
        ['Treat a slip as information.', '“What was going on just before?” is more useful than “What went wrong?”'],
        ['Be kind and keep the goal in view.', 'Research suggests people who are kind to themselves after a slip feel less guilt and more in control afterwards. Kindness is not the same as pretending the goal does not matter, so pair “that’s okay” with “what’s the next small step?”'],
        ['Keep steps small.', 'A ten-minute walk they actually do beats an hour they dread.'],
      ] },
    ],
  },
  {
    id: 'do', title: 'What to do', short: 'What to do',
    blocks: [
      { list: [
        ['Join in.', '“Shall we go for a walk?” works better than “Have you been for your walk?”'],
        ['Change the house together.', 'Eat the same meals. Keep the foods they find hardest out of sight, or out of the house.'],
        ['Find new ways to celebrate.', 'If every treat and every family event is built around food, suggest a film, a trip or a game instead.'],
        ['Give them time.', 'Take over a chore so they can cook, exercise or sleep. Tired, rushed people find everything harder.'],
        ['Be their buffer.', 'If a relative comments on their plate or their body, change the subject or say “Let’s leave that.”'],
        ['Go with them if they ask.', 'A doctor’s appointment, a first gym visit or a weigh-in can be easier with company.'],
        ['Keep doing ordinary things together.', 'They are a whole person, not a project.'],
      ] },
    ],
  },
  {
    id: 'dont', title: 'What not to do', short: 'What not to do',
    blocks: [
      { list: [
        ['Don’t monitor.', 'No checking their phone, their plate, the bin or the scale. What you see in this app is what they chose to show you — leave the rest alone.'],
        ['Don’t use rewards, bets or punishments.', 'They make it about pleasing you.'],
        ['Don’t discuss their weight with other people', 'unless they have said you can.'],
        ['Don’t test them', 'by eating their hardest foods in front of them or leaving them around.'],
        ['Don’t take over.', 'Booking a gym membership or a diet plan for them, uninvited, tells them you do not trust them to run it.'],
        ['Don’t take a setback personally.', 'Your disappointment becomes one more thing they have to manage.'],
      ] },
    ],
  },
  {
    id: 'stalls', title: 'When it stalls', short: 'When it stalls',
    blocks: [
      { p: 'A plateau or a regain is the moment support matters most, and the moment people most often go silent or start pushing.' },
      { list: [
        ['', 'Say less about the result and more about the effort: “You’re still showing up. That’s the hard part.”'],
        ['', 'Ask, “Do you want to change anything, or just keep steady for now?”'],
        ['', 'Stay close. Withdrawing reads as disappointment.'],
      ] },
    ],
  },
  {
    id: 'you', title: 'Look after yourself too', short: 'You',
    blocks: [
      { p: 'Your worry is real, and it is yours to handle. Talk to a friend or a professional about your own fears instead of handing them to the person you are supporting. You are allowed to have a bad day as well.' },
    ],
  },
  {
    id: 'help', title: 'When to get more help', short: 'More help',
    blocks: [
      { p: 'Encourage them to see a doctor, a dietitian or a therapist, and offer to go with them, if you notice any of these:' },
      { list: [
        ['', 'eating very little, skipping meals, or cutting out whole food groups'],
        ['', 'eating in secret, or eating large amounts and feeling out of control'],
        ['', 'making themselves sick, using laxatives, or exercising to “make up” for eating'],
        ['', 'their mood dropping, or talk of feeling hopeless or worthless'],
        ['', 'weight loss that is very fast'],
      ] },
      { p: 'Eating problems happen at every body size. If you think they are in immediate danger, call emergency services.' },
    ],
  },
];

export const SOURCES_NOTE = 'The evidence here is mostly small studies and clinical guidance, so treat it as the best current understanding and not as settled fact.';

// [what it supports, what the sources found, [[label, address] …]]. Each address was opened and read
// (2 Dec 2026) and the wording follows what the source itself reports — see RESEARCH.md.
export const SOURCES = [
  ['Support that respects their choices works better than pressure.', 'In a study of college women, those who felt their family and friends backed their own choices reported losing more weight; more directive support did not show the same effect. In a trial of 64 couples, feeling that kind of support from a partner predicted more weight lost over a year, and directive support did not.',
    [['Powers, Koestner and Gorin, 2008', 'https://selfdeterminationtheory.org/SDT/documents/2008_PowersKoestnerGorin_FSH.pdf'], ['Gorin et al., 2020 (Project TEAMS)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6957719']]],
  ['Pressure and criticism backfire.', 'Research described in a diary study of couples linked pressure and criticism from a partner to ignoring them, doing the opposite, and hiding the behaviour. In the diary study itself, practical help and encouragement went with better days; keeping watch gave mixed results.',
    [['Novak and Webster, 2011', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3109668']]],
  ['Undermining at home predicts weight gain.', 'In a two-year study of 633 working adults, family members undermining healthy eating was associated with gaining weight. A 2023 review describes how family and friends can sabotage a weight-loss attempt.',
    [['Wang, Pbert and Lemon, 2014', 'https://pubmed.ncbi.nlm.nih.gov/24942930/'], ['University of Surrey, 2023', 'https://surrey.ac.uk/news/sabotage-and-collusion-could-be-derailing-your-weight-loss-journey-finds-study']]],
  ['Stigma and shame make eating harder.', 'As many as 72% of adults with higher weight report weight stigma from family members. In a review, experiences of weight stigma were consistently associated with binge eating, skipping meals and less motivation to diet; stigma is also associated with avoiding exercise. These studies show a link, not proof of cause.',
    [['Vartanian and Porter, 2016', 'https://pubmed.ncbi.nlm.nih.gov/26829371/'], ['Lawrence et al., 2023', 'https://shine.lab.uconn.edu/wp-content/uploads/sites/3321/2023/07/Lawrence-et-al.-2023.pdf'], ['Duke Psychiatry, 2023', 'https://psychiatry.duke.edu/blog/weight-stigma']]],
  ['Kindness after a slip helps in the short term.', 'People who were kinder to themselves after a lapse felt less bad and more in control in the hours after, and more determined to carry on. In the one study that looked, it did not predict weight loss.',
    [['Hagerman et al., 2023', 'https://pubmed.ncbi.nlm.nih.gov/37619622/'], ['Thøgersen-Ntoumani et al., 2020', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8451927/']]],
  ['Asking, affirming and listening.', 'These come from motivational interviewing, a counselling approach built on the idea that motivation has to come from the person.',
    [['American Academy of Family Physicians, 2011', 'https://www.aafp.org/pubs/fpm/issues/2011/0500/p21.html']]],
  ['Words about weight.', 'Labels such as “obese” can feel stigmatising: put the person first, not the label. Follow the words the person uses about themselves.',
    [['Obesity Action Coalition', 'https://www.obesityaction.org/wp-content/uploads/1033162_FirstPersonOne-Pager01_041921.pdf']]],
  ['Compliments on weight loss.', 'The advice to praise something other than appearance comes from a psychotherapist’s article: a clinical view, not a research finding.',
    [['Psychology Today, 2025', 'https://www.psychologytoday.com/us/blog/body-image-and-stigma-bias/202502/the-problem-with-weight-loss-compliments']]],
  ['Conversation starters and warning signs.', '',
    [['MyHealthfinder, US Department of Health', 'https://odphp.health.gov/myhealthfinder/topics/health-conditions/diabetes/losing-weight-conversation-starters'], ['NHS: eating disorders', 'https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/behaviours/eating-disorders/overview/']]],
];

/** Every message in "Messages you can send" that works as a cheer on its own (for the tests). */
export const SENDABLE = GUIDE.flatMap((s) => s.blocks).filter((b) => b.send && !b.note).flatMap((b) => b.lines);
