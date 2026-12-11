// GAME UX: Beyond the Screen. Copy and catalog for /game-ux-course/.
// The course files themselves are not in this repository (it is public); only the free chapter is.
// Checkout: the buy buttons post the edition id to /api/services/course-checkout, which holds the Stripe prices
// (server/services/course.js). On a build without the store API the buttons ask for an email instead.

export const course = {
  name: 'GAME UX: Beyond the Screen',
  tagline: 'A practical masterclass in game UI/UX thinking, problem-solving and player-centered design.',
  samplePdf: '/downloads/game-ux-beyond-the-screen-sample.pdf',
  // Counts come from the built PDFs (courses/game-ux/out/_report.json). Update them when the course changes.
  pages: { masterclass: 247, workbook: 62, challenges: 27, solutions: 38, toolkit: 36, worksheets: 45, flows: 29, sample: 14 },
  exercises: 53,
  refundDays: 30,
};

export type Edition = { id: 'essential' | 'professional' | 'studio'; name: string; usd: number; for: string; featured?: boolean; includes: string[] };

export const editions: Edition[] = [
  {
    id: 'essential', name: 'Essential', usd: 49,
    for: 'The full course, for one reader.',
    includes: ['The illustrated masterclass: 20 chapters, 247 pages (PDF)', 'Student workbook: 53 exercises, final project and rubric', '12 game UX challenge files', 'Worked solutions for all 12 challenges', 'Glossary and reading list'],
  },
  {
    id: 'professional', name: 'Professional', usd: 99, featured: true,
    for: 'The course plus the tools to use it at work.',
    includes: ['Everything in Essential', 'UX Audit Toolkit: process, heuristics scorecard, 142 checks, report templates', 'Audit spreadsheet with calculated priority scoring', '34 printable SLOTH Framework worksheets', 'Player Flow Library: 24 reusable flows with their unhappy paths', 'Every library flow as an image for your own docs'],
  },
  {
    id: 'studio', name: 'Studio', usd: 399,
    for: 'Professional for a team of up to 10.',
    includes: ['Everything in Professional', 'Team license for 10 people in one organization', 'Use in internal training and onboarding', 'Invoice or purchase order on request'],
  },
];

// The same course as a monthly membership in the Skool community (Premium tier). Free tier: community and 6 short courses.
export const skool = {
  url: 'https://www.skool.com/strategic-sloth-game-ux-lab-3685',
  usdMonthly: 29,
  includes: ['All 20 chapters as illustrated lessons, read in the browser', 'Every PDF: masterclass, workbook, challenges and solutions', 'UX Audit Toolkit, audit spreadsheet and SLOTH worksheets', 'Player Flow Library, with every flow as an image', 'The community: Teardown Tuesday, Q&A and feedback from Rémi'],
};

export const compare: [string, string][] = [
  ['How to make a button', 'Why the button needs to exist'],
  ['How to design a menu', 'How to organize player decisions'],
  ['How to create a wireframe', 'How to identify the problem first'],
  ['How to make a beautiful HUD', 'How to manage player attention'],
  ['How to design a tutorial', 'How players learn game mechanics'],
  ['How to use a design tool', 'How to communicate design intent'],
  ['How to redesign a screen', 'How to tell if it needs redesigning'],
  ['How to generate UI with AI', 'How to judge whether generated UI solves the problem'],
];

export const sloth: [string, string, string, string][] = [
  ['S', 'Study', 'Understand the player, context, goals and constraints.', 'What is actually happening?'],
  ['L', 'Locate', 'Identify friction, confusion and the underlying problem.', 'Where and why is the player struggling?'],
  ['O', 'Organize', 'Structure information, priorities, decisions and flows.', 'What does the player need, and when?'],
  ['T', 'Test', 'Prototype alternatives and validate assumptions.', 'Does this actually solve the problem?'],
  ['H', 'Hone', 'Refine the experience using evidence and feedback.', 'How can we make it even better?'],
];

export const modules: { name: string; chapters: string[] }[] = [
  { name: 'Foundations', chapters: ['Thinking like a game UX designer', 'Understanding players and their motivations', 'Game UX versus traditional product UX', 'Cognitive load and player attention'] },
  { name: 'Problem-solving', chapters: ['Identifying the real design problem', 'Root cause analysis and prioritization', 'Evaluating existing game interfaces', 'Turning problems into design opportunities'] },
  { name: 'Flows and systems', chapters: ['Designing player journeys', 'Information architecture and navigation', 'Designing screens, states and transitions', 'Building interconnected game systems'] },
  { name: 'Interface design', chapters: ['Visual hierarchy and composition', 'HUDs, feedback and contextual information', 'Input methods, usability and accessibility', 'Design systems and reusable components'] },
  { name: 'Advanced practice', chapters: ['FTUE, tutorials and player onboarding', 'Progression, rewards and monetization UX', 'Testing, iteration and measuring success', 'AI-assisted design and critical thinking'] },
];

export const challenges: [string, string][] = [
  ['Main menu', 'Players cannot find the correct game mode'],
  ['Inventory', 'Players cannot compare equipment efficiently'],
  ['Upgrade tree', 'Players don’t understand upgrade dependencies'],
  ['HUD', 'Too much information competes for attention'],
  ['Matchmaking', 'Players don’t understand their queue status'],
  ['Character creation', 'Too many decisions overwhelm new players'],
  ['World map', 'Players cannot distinguish available objectives'],
  ['Quest journal', 'Players lose track of their priorities'],
  ['Tutorial', 'Players skip instructions and fail later'],
  ['Season pass', 'Progression and rewards are confusing'],
  ['Shop', 'Players misunderstand pricing and value'],
  ['Post-match screen', 'Players don’t understand their performance'],
];

export const audience = [
  'Junior and intermediate game UI/UX designers',
  'Indie developers with no dedicated UX designer',
  'Game designers and creative directors',
  'UI programmers and technical designers',
  'Game development students and teachers',
  'Studios training their own teams',
  'Developers building interfaces with AI tools',
];
