// The Game UX Launch Checklist: the free download on /ux-checklist/.
// 50 checks in 10 areas. Each check is a question a team can answer yes or no on its own build,
// with one line on why it matters. Keep it genre-neutral; game-specific advice belongs in an audit.

export type Check = [question: string, why: string];
export type Area = { id: string; title: string; intro: string; checks: Check[]; audit: string };

export const checklist: Area[] = [
  {
    id: 'first-session', title: 'First session', audit: 'ftue-audit',
    intro: 'Most players decide in the first few minutes. These checks protect that moment.',
    checks: [
      ['Can a new player make their first meaningful action within 30 seconds of launch?', 'Every screen before the first action is a place to quit.'],
      ['Does every tutorial hint point at something that is on screen right now?', 'A hint about something the player cannot find teaches them to ignore hints.'],
      ['Does the tutorial teach one idea per step, by doing rather than reading?', 'Players skim text. They remember what their hands did.'],
      ['Does the player get a clear win before they are asked to make a choice, spend or sign in?', 'Asks land better after a reward than before one.'],
      ['Is the goal of the game, the thing players are working toward, shown in the first session?', 'Players who never see the point leave without knowing what they missed.'],
    ],
  },
  {
    id: 'navigation', title: 'Navigation and hierarchy', audit: 'ui-ux-audit',
    intro: 'Can players find what they want, and do they know where they are?',
    checks: [
      ['Is there one obvious primary action on every screen?', 'When two buttons shout, players hesitate or pick the wrong one.'],
      ['Can a player get back to the main screen from anywhere in two taps or presses?', 'Being lost in menus feels like being trapped.'],
      ['Do tab and button names describe what is behind them, in the player\'s words?', 'Internal names ("Hub", "Meta") mean nothing to new players.'],
      ['Are badges and red dots limited to things the player can act on right now?', 'When everything has a badge, nothing does.'],
      ['Do important features have a path from the main screen, not only from a pop-up?', 'Players who close the pop-up never find the feature again.'],
    ],
  },
  {
    id: 'hud', title: 'HUD and readability', audit: 'ui-ux-audit',
    intro: 'In play, players glance. Everything on screen should earn its place.',
    checks: [
      ['During play, does the HUD show only what the player needs for the current task?', 'Currencies, offers and social buttons compete with the game.'],
      ['Is body text at least about 28 px on a 1080 p phone screen, and readable from the couch on TV?', 'Small text is the most common readability complaint.'],
      ['Does text have enough contrast with what is behind it, including busy scenes?', 'Text over art needs a plate, a shadow or an outline.'],
      ['Do celebration effects avoid covering the goals, timers or controls?', 'A combo banner that hides the goal tray hides the reason to celebrate.'],
      ['Are numbers formatted for quick reading (1.2K, 3:05, 75%)?', 'Long raw numbers slow players down when they need to decide.'],
    ],
  },
  {
    id: 'feedback', title: 'Feedback and rules', audit: 'ui-ux-audit',
    intro: 'Players should always know what just happened and why.',
    checks: [
      ['Does every input get visible or audible feedback within 100 ms?', 'Silent buttons get pressed twice.'],
      ['Is every way to lose explained before, or at, the first time it can happen?', 'A loss the player cannot explain feels unfair.'],
      ['Do rewards show what was earned and where it went?', 'Rewards that vanish into a menu feel like nothing.'],
      ['Are error and failure messages written as next steps, not codes?', '"Connection lost. Retrying…" beats "Error 0x80".'],
      ['Do hints appear when players are stuck, not on a timer while they are doing well?', 'Interrupting a good run reads as nagging.'],
    ],
  },
  {
    id: 'input', title: 'Input and controls', audit: 'ui-ux-audit',
    intro: 'Make every target easy to hit, on every device you ship on.',
    checks: [
      ['Are touch targets at least about 44 by 44 points, with space between them?', 'Missed taps feel like the game is broken.'],
      ['Does UI stay clear of notches, rounded corners and system gesture areas?', 'Safe areas differ by device. Test the smallest and the tallest.'],
      ['Can every menu be used with a controller, keyboard or touch, whichever you ship?', 'One mouse-only screen breaks a whole console or Steam Deck run.'],
      ['Is the focused element always obvious when using a controller or keyboard?', 'Players lose the cursor and assume the menu froze.'],
      ['Are destructive actions (sell, delete, reset) confirmed, and frequent ones not?', 'Confirm what is costly. Do not slow down what is common.'],
    ],
  },
  {
    id: 'accessibility', title: 'Accessibility', audit: 'ui-ux-audit',
    intro: 'Small changes here widen your audience and help everyone.',
    checks: [
      ['Does any information rely on colour alone?', 'About 1 in 12 men has a colour vision deficiency. Add a shape, icon or label.'],
      ['Can players resize text or subtitles?', 'One of the most requested options, and cheap to plan for early.'],
      ['Are subtitles on by default for story content, with a background for readability?', 'Many players play with the sound off.'],
      ['Can players turn off screen shake, flashes and heavy motion?', 'Motion and flashing can make some players unwell.'],
      ['Can controls be remapped, and can timed inputs be held instead of mashed?', 'Remapping helps players with limited mobility and everyone with a preference.'],
    ],
  },
  {
    id: 'localisation', title: 'Localisation readiness', audit: 'ui-ux-audit',
    intro: 'Text that fits in English often does not fit anywhere else.',
    checks: [
      ['Do text containers grow with the text, with a minimum font size?', 'German and French often run up to 30% longer than English.'],
      ['Is all player-facing text in string tables, not baked into images?', 'Text in art has to be redrawn for every language.'],
      ['Have you tested with a pseudo-locale (longer, accented text)?', 'It finds overflow and missing strings before translators do.'],
      ['Are dates, numbers and currencies formatted for the player\'s region?', '12/01 means two different days in two different countries.'],
      ['Do icons and colours avoid meanings that change across cultures?', 'Thumbs up, owls and red mean different things in different markets.'],
    ],
  },
  {
    id: 'economy', title: 'Store and monetisation', audit: 'ui-ux-audit',
    intro: 'Clear stores sell more and get fewer refund requests.',
    checks: [
      ['Does every offer show exactly what the player gets, before they pay?', 'Surprise contents feel like a trick, even when the deal is good.'],
      ['Are prices shown in real currency where the platform allows, and are bundles easy to compare?', 'Players who cannot compare value do not buy.'],
      ['Can players always close an offer with one clearly visible button?', 'Hidden close buttons damage trust and store ratings.'],
      ['Are ads and offers kept out of the first session\'s critical moments?', 'An ad before the first win costs more players than it earns.'],
      ['Is it clear which currency is premium and which is earned in play?', 'Mixing them up leads to accidental spending and refunds.'],
    ],
  },
  {
    id: 'settings', title: 'Settings and system', audit: 'ui-ux-audit',
    intro: 'The screens nobody designs until the week before launch.',
    checks: [
      ['Do settings take effect immediately, with a preview where it helps?', 'Players should not have to restart to see if a change worked.'],
      ['Is progress saved often, and is it clear when it is saved?', 'Lost progress is the fastest way to a one-star review.'],
      ['Do loading screens show progress, or something useful to read?', 'A frozen-looking screen makes players force-quit.'],
      ['Does the game recover well from a lost connection or being sent to the background?', 'Phones ring. Consoles sleep. Wi-Fi drops.'],
      ['Are account, privacy and delete-my-data options easy to find?', 'Store reviews and privacy law both expect it.'],
    ],
  },
  {
    id: 'launch', title: 'Before you launch', audit: 'screen-review',
    intro: 'A last pass with fresh eyes.',
    checks: [
      ['Have at least five people outside the team played the first session while you watched, without helping?', 'Five fresh players find most of the big problems.'],
      ['Have you recorded where players drop off in the first session (funnel events)?', 'Without data you are guessing which fix matters.'],
      ['Have you played the whole first session on your lowest-spec target device?', 'Slow loads and small screens change everything.'],
      ['Do store screenshots and the trailer match what players see in the first minutes?', 'A gap between store page and first session drives refunds.'],
      ['Is there one place, in game, for players to report a problem?', 'Players who can report a bug complain less in reviews.'],
    ],
  },
];

export const checkCount = checklist.reduce((n, a) => n + a.checks.length, 0);
