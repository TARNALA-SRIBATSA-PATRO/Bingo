// Words for a finished round, shared by the result popup, the round-over bar and the round
// history lists. A draw never names winners: the players who completed five lines on the same call
// are listed as tied, and no wins are awarded.
//
// result: game:over payload, gameOver state, or a gameHistory entry:
//   { winners, draw, tied, reason: 'bingo' | 'draw' | 'opponent-left' | 'abandoned', leftNames }

import { t as globalT } from '../i18n/index.js';

export function joinNames(names, t = globalT) {
  const list = (names || []).filter(Boolean);
  if (list.length <= 1) return list[0] || '';
  return `${list.slice(0, -1).join(', ')} ${t('common.and')} ${list[list.length - 1]}`;
}

export function isDrawResult(result) {
  if (!result) return false;
  if (result.reason === 'draw' || result.draw) return true;
  // Older entries without a reason: more than one "winner" was a draw.
  return !result.reason && (result.winners || []).length > 1;
}

export function isAbandoned(result) {
  return result?.reason === 'abandoned' || (!isDrawResult(result) && (result?.winners || []).length === 0);
}

const capitalise = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// The server sends the goal as English words (server/gameModes.js goalText).
const GOAL_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const PATTERN_GOALS = {
  'the four corners': 'corners',
  'both diagonals': 'diagonals',
  'the middle row and column': 'plus',
  'the outer frame': 'frame',
  'the pattern': 'pattern'
};
function goalWords(goal, t) {
  const lines = /^(\w+) lines$/.exec(goal);
  if (lines) return t('round.goal.lines', { word: lines[1], n: GOAL_WORDS[lines[1]] || lines[1] });
  const key = PATTERN_GOALS[goal];
  return key ? t(`round.goal.${key}`) : goal;
}

/**
 * Returns { kind: 'win' | 'loss' | 'draw' | 'ended', title, subtitle, short }.
 * Wording comes from i18n (round.*); pass t to use a specific translator.
 */
export function describeRound(result, { playerId, isBot = false, round = null, t = globalT } = {}) {
  const winners = result?.winners || [];
  const nameOf = (w) => (w.id === playerId ? t('round.youLower') : isBot && w.id === 'bot-opponent' ? t('round.theBot') : w.name);
  // What the round was played for (server game modes): 'five lines', 'three lines', 'the four corners'.
  const rawGoal = result?.goal || 'five lines';
  const goal = goalWords(rawGoal, t);
  const verb = /lines$/.test(rawGoal) ? t('round.verbReached') : t('round.verbCompleted');
  const vars = { goal, verb, round };

  if (isDrawResult(result)) {
    const tied = (result.tied && result.tied.length ? result.tied : winners).map(nameOf);
    const who = tied.length >= 2 ? capitalise(joinNames(tied, t)) : t('round.twoPlayers');
    return {
      kind: 'draw',
      title: t('round.drawTitle'),
      subtitle: t(tied.length > 2 ? 'round.drawAll' : 'round.drawBoth', { ...vars, who }),
      short: t('round.draw')
    };
  }

  if (isAbandoned(result)) {
    return { kind: 'ended', title: t('round.ended'), subtitle: t('round.endedSub'), short: t('round.ended') };
  }

  const winner = winners[0];
  const mine = winner.id === playerId;
  const winnerName = capitalise(nameOf(winner));
  const title = mine ? t('round.youWon') : t('round.nameWon', { name: winnerName });

  if (result?.reason === 'opponent-left') {
    const left = joinNames(result.leftNames || [], t);
    const tail = left ? t('round.leftTheRound', { names: left }) : t('round.otherLeft');
    return { kind: mine ? 'win' : 'loss', title, subtitle: t('round.leftSub', { title, tail }), short: title };
  }
  if (mine) {
    return { kind: 'win', title, subtitle: t(round ? 'round.subYouRound' : 'round.subYou', vars), short: title };
  }
  return {
    kind: 'loss',
    title,
    subtitle: t(round ? 'round.subNameRound' : 'round.subName', { ...vars, name: winnerName }),
    short: title
  };
}

// One line for a round in the history list: "Draw", "Asha won", "Asha won. Ravi left".
export function historyLine(entry, { isBot = false, t = globalT } = {}) {
  if (isDrawResult(entry)) return { draw: true, text: t('round.draw') };
  if (isAbandoned(entry)) return { draw: false, ended: true, text: t('round.endedEveryone') };
  const w = entry.winners[0];
  const name = isBot && w.id === 'bot-opponent' ? capitalise(t('round.theBot')) : w.name;
  if (entry.reason === 'opponent-left' && (entry.leftNames || []).length) {
    return { draw: false, text: t('round.historyLeft', { name, names: joinNames(entry.leftNames, t) }) };
  }
  return { draw: false, text: t('round.nameWon', { name }) };
}
