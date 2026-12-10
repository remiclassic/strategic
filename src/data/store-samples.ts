// Full sample deliverables for the store packages.
// Every sample is made on Tropic Tumble, Strategic Sloth's own game, from real play of the public browser demo.
// Pins are placed in percent of the frame (x, y). Keep findings true to the frames: if the game changes, re-capture.

export type Pin = { n: number; x: number; y: number };
export type Frame = { src: string; w: number; h: number; caption: string; pins: Pin[] };
export type Finding = {
  n: number;
  title: string;
  impact: 'High' | 'Medium' | 'Low';
  effort: 'S' | 'M' | 'L';
  area?: string;
  frame: string; // key in frames
  problem: string;
  why: string;
  fix: string;
};
export type Markup = { finding: number; before: string; after: string[] };
export type Score = { area: string; score: 1 | 2 | 3 | 4 | 5; note: string };
export type Sample = {
  sku: string;
  title: string;
  cover: string; // frame key shown on the package card
  scope: string;
  setup: string[];
  verdict: string;
  // Add src (an .mp4 or .webm under /media/store-samples/) and a poster frame to publish a recorded walkthrough;
  // without src the pages show the outline only.
  video: { length: string; chapters: [string, string][]; src?: string; poster?: string; captions?: string };
  frames: Record<string, Frame>;
  findings: Finding[];
  markups?: Markup[];
  scores?: Score[];
  nextScope?: { title: string; items: string[]; package: string };
  call?: string;
};

const m = '/media/store-samples/';
const t = '/media/tropic-tumble/';

const ftueFrames: Record<string, Frame> = {
  launch: { src: `${m}ftue-01-first-launch.webp`, w: 540, h: 1127, caption: 'First launch, Level 1, before any input', pins: [{ n: 1, x: 90, y: 12 }, { n: 2, x: 50, y: 64 }, { n: 3, x: 84, y: 93 }] },
  merge: { src: `${m}ftue-02-first-merge.webp`, w: 540, h: 1127, caption: 'Right after the first merge', pins: [{ n: 4, x: 90, y: 15 }] },
  booster: { src: `${m}ftue-03-booster-prompt.webp`, w: 540, h: 1127, caption: 'After five merges in a row, about 40 seconds in', pins: [{ n: 5, x: 90, y: 15 }, { n: 6, x: 7, y: 17 }] },
  shiny: { src: `${m}ftue-04-shiny-rule.webp`, w: 540, h: 1127, caption: 'First shiny sticker', pins: [{ n: 7, x: 90, y: 15 }] },
  leave: { src: `${m}ftue-05-leave-prompt.webp`, w: 540, h: 1127, caption: 'First goal collected, level still running', pins: [{ n: 8, x: 90, y: 15 }, { n: 9, x: 90, y: 82 }, { n: 10, x: 52, y: 86 }] },
};

const moreFrames: Record<string, Frame> = {
  home: { src: `${t}shot-3-home.webp`, w: 540, h: 960, caption: 'Home, after a few levels', pins: [{ n: 11, x: 50, y: 77 }, { n: 12, x: 28, y: 87 }, { n: 13, x: 55, y: 93 }, { n: 14, x: 10, y: 8 }] },
  level7: { src: `${t}shot-1-merge.webp`, w: 540, h: 960, caption: 'Level 7, mid-round', pins: [{ n: 15, x: 7, y: 25 }, { n: 16, x: 50, y: 23 }, { n: 17, x: 52, y: 80 }, { n: 18, x: 84, y: 7 }] },
  scene: { src: `${t}shot-2-scene.webp`, w: 540, h: 960, caption: 'Sticker scene, placing collected stickers', pins: [{ n: 19, x: 94, y: 53 }, { n: 20, x: 50, y: 86 }, { n: 21, x: 91, y: 4 }] },
};

const ftueFindings: Finding[] = [
  { n: 1, title: 'The first hint shows a sticker that is not on the board', impact: 'High', effort: 'S', frame: 'launch',
    problem: 'The opening hint says "Drag a sticker onto its twin" and shows two watermelons. There is no watermelon on the opening board.',
    why: 'The very first instruction asks the player to look for something they cannot find. Some players scan the board, find nothing and stall in the first five seconds.',
    fix: 'Show a sticker that is on the board, ideally the fox, and point the hand at a real pair. Better: highlight one real pair and dim the rest for the first move.' },
  { n: 2, title: 'No pair stands out on the first board', impact: 'High', effort: 'S', frame: 'launch',
    problem: 'About 30 stickers in four types sit in one tight pile. Every type has many twins, so nothing says "start here".',
    why: 'The first move should be impossible to miss. Choice here slows the first win down.',
    fix: 'Start Level 1 with fewer stickers (two types, three pairs), spaced out. Add the full pile from Level 2.' },
  { n: 3, title: 'The goal tray is not explained', impact: 'Medium', effort: 'S', frame: 'launch',
    problem: 'Four goals sit at the bottom with "0/1" under each. Nothing says that these are the goals, or how a sticker gets there.',
    why: 'Players do not know what finishes the level, so they merge at random instead of working toward a goal.',
    fix: 'After the first merge, pulse the fox goal and add one line: "Make a shiny fox to collect it".' },
  { n: 4, title: 'Three new words in the second hint', impact: 'Medium', effort: 'S', frame: 'merge',
    problem: '"Two jellies make a painted sticker. Merge two painted ones next!" introduces jelly and painted at once, and shiny follows a few moves later.',
    why: 'Players learn by doing, one idea at a time. Named states they have not seen yet do not stick.',
    fix: 'Cut the names from the tutorial. "Nice! Now merge two of those." Teach the words later, in the album, where they matter.' },
  { n: 5, title: '"Stuck?" appears while the player is not stuck', impact: 'Medium', effort: 'S', frame: 'booster',
    problem: 'The booster hint fires after five good merges in a row.',
    why: 'It breaks a flow that is working and reads as a sales nudge. When the player really is stuck later, they have learned to ignore it.',
    fix: 'Show it only after 8 to 10 seconds without a merge, or when no pair is reachable.' },
  { n: 6, title: 'Boosters have counts but no names', impact: 'Low', effort: 'S', frame: 'booster',
    problem: 'Four round buttons on the left, each with a "3". Nothing says what the bulb, arrows, magnet and book do.',
    why: 'Players do not spend what they do not understand, so the free boosters are wasted and the paid ones never sell.',
    fix: 'The first time a booster is useful, give it a free, guided use with a one-line label.' },
  { n: 7, title: 'The shiny rule lands late, but it is the real goal', impact: 'Medium', effort: 'S', frame: 'shiny',
    problem: 'Only the third hint says that shiny stickers are what you collect. Until then the player does not know why they are merging.',
    why: 'The reason to play is the collection. Players who never get that far quit with no idea what the game is about.',
    fix: 'Show the end state up front: before the first move, a three-frame strip jelly → painted → shiny → into the tray.' },
  { n: 8, title: 'The game asks the player to leave the level mid-round', impact: 'High', effort: 'M', frame: 'leave',
    problem: 'After the first goal, the hint says "New sticker for your scene! Tap the Home button to place it" while 3 of 4 goals are still open.',
    why: 'Following the instruction takes the player out of their first level before they finish it. The first win is the most important moment of the session.',
    fix: 'Hold this prompt until the level is won, then go straight to the scene with the new stickers ready to place.' },
  { n: 9, title: 'The Home button carries the next step, with no label', impact: 'Low', effort: 'S', frame: 'leave',
    problem: 'A green "1" badge appears on Home. "Home" reads as "quit", not "place your sticker".',
    why: 'The button name fights the action it now stands for.',
    fix: 'When a sticker is ready, swap the label for "Place" or show the sticker itself on the button.' },
  { n: 10, title: 'Progress 1/4 is shown twice, small', impact: 'Low', effort: 'S', frame: 'leave',
    problem: 'A thin bar and "1/4" sit above the tray, which already shows a tick on the fox.',
    why: 'Two signals for one fact compete for the same glance.',
    fix: 'Keep the ticks in the tray and drop the bar, or make the bar the main signal and fill it with a small celebration.' },
];

const homeFindings: Finding[] = [
  { n: 11, title: 'PLAY covers the scene it belongs to', impact: 'Medium', effort: 'S', area: 'Navigation and hierarchy', frame: 'home',
    problem: 'The PLAY button sits on top of the Lagoon Float card and hides half of it.',
    why: 'The scene is the reward. Hiding it under the button weakens the reason to press PLAY.',
    fix: 'Move PLAY under the card, or shrink the card and keep the scene fully visible above the button.' },
  { n: 12, title: 'Neighbour scenes are cut off with no swipe hint', impact: 'Medium', effort: 'S', area: 'Navigation and hierarchy', frame: 'home',
    problem: 'The "Picnic" and "Waterfall" labels peek out from under PLAY and the tab bar.',
    why: 'Players cannot tell these are other scenes they can browse.',
    fix: 'Show the next card edges at the sides and add page dots.' },
  { n: 13, title: 'Three badges compete in the tab bar', impact: 'Medium', effort: 'S', area: 'Feedback and readability', frame: 'home',
    problem: 'Events, Home and Stories all show badges at once.',
    why: 'When everything calls for attention, nothing does. Players learn to ignore badges.',
    fix: 'One badge at a time, for the most valuable next step. Others show a dot.' },
  { n: 14, title: 'Player level icon reads as a currency', impact: 'Low', effort: 'S', area: 'Feedback and readability', frame: 'home',
    problem: 'The fox avatar has a star with a "4", in the same corner style as gems and energy.',
    why: 'Players look for a way to spend it.',
    fix: 'Label it "Lv 4" and add a thin progress ring around the avatar.' },
  { n: 15, title: 'Boosters cover the play area on small phones', impact: 'Medium', effort: 'M', area: 'Input', frame: 'level7',
    problem: 'The booster column overlaps the left edge of the board.',
    why: 'Drags that start near the left edge hit a booster instead of a sticker.',
    fix: 'Move boosters into the bottom bar, or reserve a safe column the board never fills.' },
  { n: 16, title: 'The dashed line is never explained', impact: 'High', effort: 'S', area: 'First session', frame: 'level7',
    problem: 'A dashed line runs across the top of the board. Nothing says what happens if stickers cross it.',
    why: 'If it is the fail line, players lose without knowing why. A loss the player cannot explain feels unfair, and unfair losses make people quit.',
    fix: 'Teach it the first time stickers get close: flash the line red and say "Keep stickers below the line".' },
  { n: 17, title: 'Combo banner covers the goals', impact: 'Medium', effort: 'S', area: 'Feedback and readability', frame: 'level7',
    problem: '"Combo x3!" fills the band above the goal tray and covers the progress bar for about a second.',
    why: 'The celebration hides the thing it celebrates.',
    fix: 'Anchor the combo text near the merge, smaller, and keep the tray clear.' },
  { n: 18, title: 'Two currencies and a timer in one corner', impact: 'Low', effort: 'M', area: 'Feedback and readability', frame: 'level7',
    problem: 'Gems, energy, a "+" on each and a 0:12 timer are stacked top right.',
    why: 'In a round, players only need the goals. The economy is noise here and invites accidental taps on "+".',
    fix: 'Hide currencies during rounds; show them on Home and in the shop.' },
  { n: 19, title: 'States differ by colour and texture only', impact: 'High', effort: 'M', area: 'Accessibility', frame: 'scene',
    problem: 'Jelly, painted and shiny versions of a sticker share a shape and differ in fill and outline. The pink and orange jelly stickers may be hard to tell apart with red-green colour blindness.',
    why: 'About 1 in 12 men has a colour vision deficiency. For them, telling pairs apart is the whole game.',
    fix: 'Add a shape cue per state (outline, a small badge, a shine sweep) and check the palette in a colour-blind simulator.' },
  { n: 20, title: 'PLACED 11/12 does not say where the last one is', impact: 'Low', effort: 'S', area: 'First session', frame: 'scene',
    problem: 'The counter shows one sticker missing but not which slot is empty.',
    why: 'Players hunt around the scene instead of going back to play.',
    fix: 'Pulse the empty slot and show the missing sticker as a silhouette.' },
  { n: 21, title: 'Text is baked into wooden signs', impact: 'Medium', effort: 'M', area: 'Localisation risk', frame: 'scene',
    problem: 'Titles sit in fixed pill and plank shapes sized for short English words. Tutorial bubbles already wrap to three lines in English at a 412 pixel width.',
    why: 'German and French often run up to 30% longer, so text will overflow or shrink below a readable size.',
    fix: 'Let pills grow to the text, set a minimum font size, and test with a pseudo-locale before translating.' },
];

export const storeSamples: Sample[] = [
  {
    sku: 'screen-review',
    cover: 'launch',
    title: 'Screen Review: the first launch of Tropic Tumble',
    scope: 'One flow, three screens: first launch, first merge, first booster hint.',
    setup: ['Browser demo, phone size (412 × 860)', 'Played fresh, no prior save', 'About 45 seconds of play'],
    verdict: 'The art and the merge feel are inviting, but the first instruction points at a sticker that is not there, and the hints that follow add jargon before the player has had a first win. All five fixes are small text and level-layout changes.',
    video: { length: '17 min', chapters: [['0:00', 'What I looked at and how'], ['1:10', 'First launch: the missing watermelon'], ['4:30', 'The crowded first board'], ['7:45', 'Hint copy: jelly, painted, shiny'], ['11:20', 'The "Stuck?" prompt'], ['14:00', 'Top five fixes, in order']] },
    frames: { launch: ftueFrames.launch, merge: ftueFrames.merge, booster: ftueFrames.booster },
    findings: [1, 2, 4, 5, 6].map((n) => ftueFindings.find((f) => f.n === n)!),
  },
  {
    sku: 'ftue-audit',
    cover: 'leave',
    title: 'FTUE Audit: the first session of Tropic Tumble',
    scope: 'The first session on one platform: first launch, Level 1 tutorial, first goal collected, first trip to a sticker scene.',
    setup: ['Browser demo, phone size (412 × 860)', 'Played fresh, no prior save', 'Level 1 through the first sticker scene'],
    verdict: 'The first session is short and charming, and players get a merge within seconds. It loses people in three places: the opening hint shows a sticker that is not there, the real goal (collect shiny stickers) is explained last, and the game asks the player to leave Level 1 before they win it. Fixing those three is about a week of design and tuning, with no new art.',
    video: { length: '3 videos, 34 min', chapters: [['Flow 1', 'First launch to first merge (9 min)'], ['Flow 2', 'Level 1 to first goal collected (14 min)'], ['Flow 3', 'First trip to a sticker scene (11 min)']] },
    frames: { ...ftueFrames, scene: moreFrames.scene },
    findings: ftueFindings,
    markups: [
      { finding: 8, before: 'Mid-level: "Tap the Home button to place it"', after: ['Level stays on screen until all four goals are collected', 'Win screen: "4 new stickers for Waterfall Picnic"', 'One button, "Place them", opens the scene with the stickers in hand', 'Home keeps its normal meaning'] },
      { finding: 1, before: 'Hint shows watermelons, board has none', after: ['Board dims except one fox pair', 'Hand animates the drag between the two real foxes', 'Text: "Drag a fox onto its twin"', 'Dim lifts after the first merge'] },
      { finding: 7, before: 'Shiny is explained on the third hint', after: ['Before the first move: a 3-frame strip, jelly → painted → shiny → tray', 'Tray goal pulses at the end of the strip', 'Text: "Make it shiny to collect it"', 'Strip shown once, replayable from the pause menu'] },
    ],
    call: 'A 30 minute call to go through the fix list, answer questions and agree what to change first.',
  },
  {
    sku: 'ui-ux-audit',
    cover: 'home',
    title: 'UI & UX Audit: Tropic Tumble on mobile',
    scope: 'Six areas across the first session, Home, a mid-game level and a sticker scene: first session, navigation and hierarchy, feedback and readability, input, accessibility and localisation risk.',
    setup: ['Browser demo, phone size (412 × 860)', 'Fresh save, plus screens from later levels', 'One frame for every finding'],
    verdict: 'Tropic Tumble looks finished and feels good to touch. The UI is let down by explanation, not by craft: the first session hides the goal, mid-game screens leave rules unexplained (the dashed line), and colour carries too much meaning for colour-blind players. Most fixes are small. The two bigger ones are a colour-blind pass on sticker states and making text containers ready for translation.',
    video: { length: '8 recordings, 52 min', chapters: [['1', 'First session'], ['2', 'Home and scene browsing'], ['3', 'Level 7 HUD'], ['4', 'Boosters and input'], ['5', 'Sticker scenes'], ['6', 'Colour-blind simulation'], ['7', 'Pseudo-locale text test'], ['8', 'Summary']] },
    frames: { ...ftueFrames, ...moreFrames },
    findings: [...ftueFindings.filter((f) => [1, 7, 8].includes(f.n)).map((f) => ({ ...f, area: 'First session' })), ...homeFindings],
    scores: [
      { area: 'First session', score: 2, note: 'Fast first merge, but the goal and the rules come late, and the game pulls players out of Level 1.' },
      { area: 'Navigation and hierarchy', score: 3, note: 'Clear tab bar. Home buries the scenes under PLAY.' },
      { area: 'Feedback and readability', score: 3, note: 'Juicy merges and combos, but badges and banners compete with goals.' },
      { area: 'Input', score: 4, note: 'Drag feels good. Booster column crowds the left edge.' },
      { area: 'Accessibility', score: 2, note: 'Sticker states rely on colour and texture to tell them apart.' },
      { area: 'Localisation risk', score: 2, note: 'Fixed-size signs and pills. English already wraps.' },
    ],
    nextScope: { title: 'Recommended next scope', package: 'flow-redesign', items: ['Redesign the first session: Level 1 layout, four hint screens, the win-to-scene handoff', 'Colour-blind pass on sticker states, with a shape cue per state', 'A text container spec for translation (min sizes, growth rules), tested with a pseudo-locale', 'About 2 weeks. Fits the Flow Redesign package; the audit fee is credited if booked within 30 days.'] },
    call: 'A 60 minute findings call, plus one round of written questions.',
  },
];

export const sampleFor = (sku: string) => storeSamples.find((s) => s.sku === sku);
