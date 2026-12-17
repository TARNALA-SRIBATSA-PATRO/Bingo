// Every line of text in the guided practice game (components/TutorialLayer.jsx), in one place so it
// can be translated as a whole. `{n}`, `{i}` and `{total}` are filled in with fmt().

export const TUTORIAL_COPY = {
  offer: {
    eyebrow: 'New here',
    title: 'Learn in a quick practice game',
    body: 'A short game against an easy bot, with tips at each step. It takes about a minute and does not count in your stats.',
    learn: 'Learn in a quick practice game',
    skip: 'Skip'
  },
  steps: {
    fill: {
      title: 'Fill your card',
      body: 'Your card holds the numbers 1 to 25, each once. Press Shuffle to fill it in one go.'
    },
    start: {
      title: 'Start the match',
      body: 'Your card is ready. Press Start match to play.'
    },
    turn: {
      title: 'Your turn',
      body: 'Tap the highlighted number on your card.',
      confirm: 'Now press Call {n}. It is marked on every card.',
      waiting: 'The bot called first. Your turn is next.'
    },
    bot: {
      title: 'The bot calls next',
      waiting: 'The bot is choosing a number from its own card.',
      body: 'The bot called {n}. It is marked on your card too, so every call counts for both of you.'
    },
    lines: {
      title: 'Five lines spell BINGO',
      body: 'A full row, column or diagonal lights one letter. Light all five letters first to win.'
    },
    finish: {
      title: 'Finish the game',
      body: 'Your turn. Pick numbers that finish your lines, then press Call.',
      waiting: 'The bot is calling. Your turn is next.'
    },
    ready: {
      title: "You're ready",
      won: 'You won the practice game.',
      lost: 'The bot won this one. You know the game now.',
      draw: 'A draw. You know the game now.',
      skipped: 'That is the whole game.',
      body: 'Pick how you want to play next.'
    }
  },
  buttons: {
    next: 'Next',
    back: 'Back',
    skip: 'Skip',
    skipToEnd: 'Skip to the end',
    playBot: 'Play the bot',
    quick: 'Quick match',
    room: 'Make a room',
    close: 'Close'
  },
  exit: {
    title: 'Leave the practice game?',
    body: 'You can start it again any time from the menu.',
    confirm: 'Leave',
    cancel: 'Keep learning'
  },
  progress: 'Step {i} of {total}',
  menuItem: 'Practice with guide',
  howToPlayButton: 'Practice with guide',
  playerName: 'You'
};

export function fmt(text, vars = {}) {
  return String(text || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

// The same shape with every line run through t('tutorial.<path>') (i18n/en.game.js holds these
// keys, so English reads exactly as above). t is passed in so this file stays import-free.
export function localizeCopy(t, obj = TUTORIAL_COPY, prefix = 'tutorial') {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = typeof v === 'string' ? t(`${prefix}.${k}`) : localizeCopy(t, v, `${prefix}.${k}`);
  }
  return out;
}
