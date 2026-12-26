// Vyapari rules module: an original Indian city-trading board game for 2 to 6 players.
// Pure, dependency-free, deterministic given rng and now. State is plain JSON (games/README.md).
//
// The board is a loop of 36 squares: four corners (Start, Detention, Chaupal, Raid) and eight
// squares on each side. Eighteen cities in six regions, two railway junctions, two airports, two
// utilities, two tax squares and two card decks (Bazaar and Yatra). Coins are play points only.
//
// Phases (state.phase):
//   roll     the turn player rolls (or, in Detention, may pay the fine first). Managing property
//            and offering trades is allowed before rolling.
//   buy      the turn player landed on an unowned square: buy it or decline (it then goes to auction)
//   auction  quick open auction; every player still in the game may bid or pass
//   main     after the roll: manage, trade, then end the turn
//   trade    an offer waits for an answer from trade.waiting (accept, reject or counter)
//   debt     the debtor must raise coins (sell shops, mortgage) and pay, or declare bankruptcy
//   over     game finished

export const N_SQ = 36;
export const SALARY = 200;
export const FINE = 50;
export const MAX_DOUBLES = 3;
export const DETENTION = 9;
export const AUCTION_OPEN_MS = 10000;
export const AUCTION_BID_MS = 7000;
export const TRADE_MS = 25000;
export const AWAY_AFTER = 3;
export const AWAY_MS = 3000;
export const MAX_OFFERS_PER_TURN = 3;
export const MAX_COUNTERS = 4;
export const MAX_TRADE_SQ = 8;
export const TURN_CAP = 1200;
export const MIN_BID_STEP = 10;
export const MALL = 5;
export const RENT_MULT = [1, 4, 12, 30, 42, 55];
export const TRANSPORT_RENT = [0, 25, 50, 100, 200];
export const UTIL_MULT = [0, 4, 10];

export const REGIONS = {
  ne: { sq: [1, 3, 4], shop: 50 },
  east: { sq: [6, 8, 10], shop: 50 },
  central: { sq: [12, 13, 15], shop: 100 },
  south: { sq: [17, 19, 21], shop: 100 },
  west: { sq: [24, 25, 28], shop: 150 },
  north: { sq: [30, 31, 35], shop: 200 },
};
export const REGION_IDS = Object.keys(REGIONS);

const C = (key, region, price) => ({ kind: 'city', key, region, price });
export const SQUARES = [
  { kind: 'start', key: 'start' },
  C('agartala', 'ne', 60),
  { kind: 'bazaar', key: 'bazaar' },
  C('shillong', 'ne', 60),
  C('guwahati', 'ne', 80),
  { kind: 'rail', key: 'howrah', price: 200 },
  C('patna', 'east', 100),
  { kind: 'yatra', key: 'yatra' },
  C('ranchi', 'east', 100),
  { kind: 'detention', key: 'detention' },
  C('kolkata', 'east', 120),
  { kind: 'util', key: 'power', price: 150 },
  C('bhopal', 'central', 140),
  C('raipur', 'central', 140),
  { kind: 'rail', key: 'nagpur', price: 200 },
  C('indore', 'central', 160),
  { kind: 'bazaar', key: 'bazaar' },
  C('kochi', 'south', 180),
  { kind: 'rest', key: 'chaupal' },
  C('hyderabad', 'south', 180),
  { kind: 'yatra', key: 'yatra' },
  C('chennai', 'south', 200),
  { kind: 'tax', key: 'toll', amount: 75 },
  { kind: 'air', key: 'bengaluru', price: 200 },
  C('ahmedabad', 'west', 220),
  C('pune', 'west', 220),
  { kind: 'bazaar', key: 'bazaar' },
  { kind: 'raid', key: 'raid' },
  C('mumbai', 'west', 240),
  { kind: 'util', key: 'water', price: 150 },
  C('jaipur', 'north', 260),
  C('lucknow', 'north', 260),
  { kind: 'air', key: 'goa', price: 200 },
  { kind: 'yatra', key: 'yatra' },
  { kind: 'tax', key: 'property', amount: 150 },
  C('delhi', 'north', 320),
];
SQUARES.forEach((q, i) => {
  q.i = i;
  if (q.kind === 'city') {
    q.base = Math.ceil(q.price / 12);
    q.rent = RENT_MULT.map((m) => q.base * m);
    q.shop = REGIONS[q.region].shop;
  }
});
export const OWNABLE = SQUARES.filter((q) => q.price).map((q) => q.i);
export const TRANSPORT = SQUARES.filter((q) => q.kind === 'rail' || q.kind === 'air').map((q) => q.i);
export const UTILS = SQUARES.filter((q) => q.kind === 'util').map((q) => q.i);
export const isOwnable = (i) => Number.isInteger(i) && i >= 0 && i < N_SQ && !!SQUARES[i].price;
export const mortgageValue = (i) => Math.floor(SQUARES[i].price / 2);
export const unmortgageCost = (i) => Math.ceil((mortgageValue(i) * 11) / 10);

// Event cards. Effects are applied by the rules; the words live in the client's meta.js.
export const BAZAAR = [
  { id: 'diwali', gain: 150 },
  { id: 'gst', gain: 50 },
  { id: 'monsoon', repairs: [25, 100] },
  { id: 'wedding', collectEach: 20 },
  { id: 'harvest', gain: 100 },
  { id: 'licence', pay: 50 },
  { id: 'auditor', pay: 75 },
  { id: 'interest', gain: 40 },
  { id: 'feast', payEach: 15 },
  { id: 'inquiry', detention: true },
];
export const YATRA = [
  { id: 'home', moveTo: 0 },
  { id: 'nagpur', moveTo: 14 },
  { id: 'delhi', moveTo: 35 },
  { id: 'kochi', moveTo: 17 },
  { id: 'back3', back: 3 },
  { id: 'nearest', nearestTransport: true },
  { id: 'kolkata', moveTo: 10 },
  { id: 'missed', pay: 50 },
  { id: 'allowance', gain: 100 },
  { id: 'visa', detention: true },
];
const DECKS = { bazaar: BAZAAR, yatra: YATRA };

export const TOKENS = ['rickshaw', 'kite', 'elephant', 'lotus', 'tabla', 'cycle'];

const OPTIONS = {
  length: { values: ['classic', 30, 45, 60], default: 45 },
  startCoins: { values: [1000, 1500, 2000], default: 1500 },
  turnTime: { values: [20, 30, 45], default: 30 },
};

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null || raw === '') return o.default;
  const hit = o.values.find((v) => String(v) === String(raw));
  if (hit === undefined) throw new Error(`bad-option-${name}`);
  return hit;
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const rnd = (rng) => Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
const rollDie = (rng) => 1 + Math.floor(rnd(rng) * 6);
function shuffled(n, rng) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd(rng) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---- derived values (work on state or view: same field names) ----------------------------------

export const activeIds = (s) => s.players.filter((p) => !s.out[p] && !s.gone[p]);
export const regionOf = (i) => SQUARES[i].region || null;
export function ownsRegion(s, pid, region) { return REGIONS[region].sq.every((i) => s.owner[i] === pid); }
export function regionBuilt(s, region) { return REGIONS[region].sq.some((i) => s.build[i] > 0); }
export function countOwned(s, pid, list) { return list.reduce((n, i) => n + (s.owner[i] === pid ? 1 : 0), 0); }

// Rent due on square i for a roll totalling `dice` (utilities); 0 when unowned or mortgaged.
export function rentFor(s, i, dice = 7) {
  const q = SQUARES[i];
  const owner = s.owner[i];
  if (!q.price || owner == null || s.mortgaged[i]) return 0;
  if (q.kind === 'city') {
    const b = s.build[i] || 0;
    if (b > 0) return q.rent[b];
    return ownsRegion(s, owner, q.region) ? q.base * 2 : q.base;
  }
  if (q.kind === 'rail' || q.kind === 'air') return TRANSPORT_RENT[countOwned(s, owner, TRANSPORT)];
  return UTIL_MULT[countOwned(s, owner, UTILS)] * dice;
}

export function buildingValue(i, b) { return (b || 0) * (SQUARES[i].shop || 0); }

export function netWorth(s, pid) {
  if (s.out[pid] || s.gone[pid]) return 0;
  let w = s.coins[pid] || 0;
  for (const i of OWNABLE) {
    if (s.owner[i] !== pid) continue;
    w += s.mortgaged[i] ? SQUARES[i].price - mortgageValue(i) : SQUARES[i].price;
    w += buildingValue(i, s.build[i]);
  }
  return w;
}

// Coins a player could raise by selling every building (at half cost) and mortgaging the rest.
export function liquidValue(s, pid) {
  let v = 0;
  for (const i of OWNABLE) {
    if (s.owner[i] !== pid) continue;
    v += Math.floor(buildingValue(i, s.build[i]) / 2);
    if (!s.mortgaged[i]) v += mortgageValue(i);
  }
  return v;
}

export function canBuild(s, pid, i) {
  const q = SQUARES[i];
  if (!q || q.kind !== 'city' || s.owner[i] !== pid) return 'not-yours';
  if (!ownsRegion(s, pid, q.region)) return 'need-region';
  const sqs = REGIONS[q.region].sq;
  if (sqs.some((j) => s.mortgaged[j])) return 'region-mortgaged';
  const b = s.build[i] || 0;
  if (b >= MALL) return 'max-built';
  if (b > Math.min(...sqs.map((j) => s.build[j] || 0))) return 'build-evenly';
  if (s.coins[pid] < q.shop) return 'no-coins';
  return null;
}

export function canSell(s, pid, i) {
  const q = SQUARES[i];
  if (!q || q.kind !== 'city' || s.owner[i] !== pid) return 'not-yours';
  const b = s.build[i] || 0;
  if (b <= 0) return 'nothing-built';
  if (b < Math.max(...REGIONS[q.region].sq.map((j) => s.build[j] || 0))) return 'sell-evenly';
  return null;
}

export function canMortgage(s, pid, i) {
  if (!isOwnable(i) || s.owner[i] !== pid) return 'not-yours';
  if (s.mortgaged[i]) return 'already-mortgaged';
  const r = regionOf(i);
  if (r && regionBuilt(s, r)) return 'sell-shops-first';
  return null;
}

export function canUnmortgage(s, pid, i) {
  if (!isOwnable(i) || s.owner[i] !== pid) return 'not-yours';
  if (!s.mortgaged[i]) return 'not-mortgaged';
  if (s.coins[pid] < unmortgageCost(i)) return 'no-coins';
  return null;
}

// Trade check. side = { sq: [...], coins }. Returns an error code or null.
export function checkTrade(s, from, to, give, get) {
  if (from === to) return 'bad-trade';
  if (!s.players.includes(to) || s.out[to] || s.gone[to]) return 'bad-partner';
  for (const [side, who] of [[give, from], [get, to]]) {
    if (!side || typeof side !== 'object' || Array.isArray(side)) return 'bad-trade';
    const keys = Object.keys(side);
    if (keys.some((k) => k !== 'sq' && k !== 'coins')) return 'bad-trade';
    if (!Array.isArray(side.sq) || side.sq.length > MAX_TRADE_SQ) return 'bad-trade';
    if (!Number.isInteger(side.coins) || side.coins < 0) return 'bad-trade';
    if (new Set(side.sq).size !== side.sq.length) return 'bad-trade';
    for (const i of side.sq) {
      if (!isOwnable(i)) return 'bad-trade';
      if (s.owner[i] !== who) return 'trade-not-owned';
      const r = regionOf(i);
      if (r && regionBuilt(s, r)) return 'trade-has-shops';
    }
    if (side.coins > s.coins[who]) return 'trade-no-coins';
  }
  if (!give.sq.length && !get.sq.length) return 'trade-empty';
  if (!give.sq.length && !give.coins && !get.sq.length) return 'trade-empty';
  return null;
}

// ---- state helpers ------------------------------------------------------------------------------

function phaseMs(s, pid, phase) {
  if (phase === 'auction') return AUCTION_OPEN_MS;
  if (phase === 'trade') return TRADE_MS;
  return s.away[pid] ? AWAY_MS : s.options.turnTime * 1000;
}

function setPhase(s, phase, now, who = s.turn) {
  s.phase = phase;
  s.deadline = now + phaseMs(s, who, phase);
  return s;
}

function remember(s, e) {
  s.history.push(e);
  if (s.history.length > 30) s.history.splice(0, s.history.length - 30);
}

function log(s, e) {
  s.logSeq += 1;
  s.log.push({ seq: s.logSeq, ...e });
  if (s.log.length > 14) s.log.splice(0, s.log.length - 14);
}

function gain(s, pid, n) { s.coins[pid] += n; }

function endGame(s, reason) {
  const alive = activeIds(s).sort((a, b) => netWorth(s, b) - netWorth(s, a) || s.players.indexOf(a) - s.players.indexOf(b));
  const gone = s.players.filter((p) => !alive.includes(p) && !s.ranks.includes(p));
  s.ranks = [...alive, ...s.ranks, ...gone];
  s.finalWorth = Object.fromEntries(s.players.map((p) => [p, netWorth(s, p)]));
  s.phase = 'over';
  s.turn = null;
  s.deadline = null;
  s.auction = null;
  s.trade = null;
  s.debt = null;
  s.pending = null;
  s.winner = alive[0] || null;
  s.endReason = reason;
  return s;
}

function nextTurn(s, now) {
  const alive = activeIds(s);
  if (alive.length <= 1) return endGame(s, 'last');
  s.turnNo += 1;
  if (s.turnNo >= TURN_CAP) return endGame(s, 'cap');
  const n = s.players.length;
  const idx = s.players.indexOf(s.turn);
  for (let k = 1; k <= n; k++) {
    const pid = s.players[(idx + k) % n];
    if (!s.out[pid] && !s.gone[pid]) {
      s.turn = pid;
      s.doubles = 0;
      s.rolledDouble = false;
      s.offers = 0;
      s.pending = null;
      s.debt = null;
      s.trade = null;
      s.auction = null;
      return setPhase(s, 'roll', now, pid);
    }
  }
  return endGame(s, 'last');
}

// After a landing resolved with nothing pending: roll again on a double, else manage/end.
function finishLanding(s, now) {
  if (s.phase === 'over') return s;
  const pid = s.turn;
  if (s.rolledDouble && s.held[pid] == null) return setPhase(s, 'roll', now);
  return setPhase(s, 'main', now);
}

function sendToDetention(s, pid, now) {
  const from = s.pos[pid];
  s.pos[pid] = DETENTION;
  s.held[pid] = 0;
  s.rolledDouble = false;
  s.doubles = 0;
  s.moveSeq += 1;
  s.lastMove = { seq: s.moveSeq, by: pid, from, to: DETENTION, jump: true };
  log(s, { k: 'detained', by: pid });
  return setPhase(s, 'main', now);
}

// Pay `amount` from pid to `to` (a player id, or null for the bank). `split`: list of players the
// amount is shared among (card "pay each player"). When pid cannot pay, the debt phase starts.
function charge(s, pid, to, amount, now, after, reason, split = null) {
  if (amount <= 0) return continueAfter(s, after, now);
  if (s.coins[pid] >= amount) {
    payOut(s, pid, to, amount, split);
    log(s, { k: reason || 'paid', by: pid, to, amount });
    return continueAfter(s, after, now);
  }
  if (s.coins[pid] + liquidValue(s, pid) < amount) {
    log(s, { k: reason || 'paid', by: pid, to, amount });
    return bankrupt(s, pid, to, now, split);
  }
  s.debt = { by: pid, to, amount, split, after, reason: reason || 'paid' };
  return setPhase(s, 'debt', now, pid);
}

function payOut(s, pid, to, amount, split) {
  s.coins[pid] -= amount;
  if (split && split.length) {
    const each = Math.floor(amount / split.length);
    for (const p of split) gain(s, p, each);
  } else if (to != null) {
    gain(s, to, amount);
  }
}

function continueAfter(s, after, now) {
  if (!after || after.kind === 'land') return finishLanding(s, now);
  if (after.kind === 'move') return moveBy(s, s.turn, after.steps, now);
  if (after.kind === 'main') return setPhase(s, 'main', now);
  return finishLanding(s, now);
}

// Return every square of pid to the bank (or to creditor). Buildings are sold back first.
function bankrupt(s, pid, creditor, now, split = null) {
  let coins = s.coins[pid];
  for (const i of OWNABLE) {
    if (s.owner[i] !== pid) continue;
    coins += Math.floor(buildingValue(i, s.build[i]) / 2);
    s.build[i] = 0;
  }
  const toPlayer = creditor != null && !s.out[creditor] && !s.gone[creditor];
  for (const i of OWNABLE) {
    if (s.owner[i] !== pid) continue;
    if (toPlayer) { s.owner[i] = creditor; } else { s.owner[i] = null; s.mortgaged[i] = false; }
  }
  if (toPlayer) gain(s, creditor, Math.max(0, coins));
  else if (split && split.length) {
    const alive = split.filter((p) => !s.out[p] && !s.gone[p]);
    const each = alive.length ? Math.floor(Math.max(0, coins) / alive.length) : 0;
    for (const p of alive) gain(s, p, each);
  }
  s.coins[pid] = 0;
  s.out[pid] = true;
  delete s.held[pid];
  s.ranks.unshift(pid);
  s.debt = null;
  log(s, { k: 'bankrupt', by: pid, to: toPlayer ? creditor : null });
  if (activeIds(s).length <= 1) return endGame(s, 'last');
  if (s.turn === pid) return nextTurn(s, now);
  return finishLanding(s, now);
}

// Move pid forward `steps` squares (collecting the salary on passing or landing on Start).
function moveBy(s, pid, steps, now) {
  const from = s.pos[pid];
  const to = (from + steps) % N_SQ;
  if (from + steps >= N_SQ) { gain(s, pid, SALARY); log(s, { k: 'salary', by: pid, amount: SALARY }); }
  s.pos[pid] = to;
  s.moveSeq += 1;
  s.lastMove = { seq: s.moveSeq, by: pid, from, to, steps };
  return land(s, pid, now, 1);
}

function moveTo(s, pid, to, now, mult = 1) {
  const from = s.pos[pid];
  if (to < from) { gain(s, pid, SALARY); log(s, { k: 'salary', by: pid, amount: SALARY }); }
  s.pos[pid] = to;
  s.moveSeq += 1;
  s.lastMove = { seq: s.moveSeq, by: pid, from, to, steps: (to - from + N_SQ) % N_SQ };
  return land(s, pid, now, mult);
}

function land(s, pid, now, mult) {
  const i = s.pos[pid];
  const q = SQUARES[i];
  if (q.price) {
    const owner = s.owner[i];
    if (owner == null) {
      s.pending = i;
      return setPhase(s, 'buy', now);
    }
    if (owner === pid || s.mortgaged[i]) return finishLanding(s, now);
    const dice = s.dice ? s.dice[0] + s.dice[1] : 7;
    const rent = rentFor(s, i, dice) * mult;
    return charge(s, pid, owner, rent, now, { kind: 'land' }, 'rent');
  }
  if (q.kind === 'tax') return charge(s, pid, null, q.amount, now, { kind: 'land' }, 'tax');
  if (q.kind === 'raid') return sendToDetention(s, pid, now);
  if (q.kind === 'bazaar' || q.kind === 'yatra') return drawCard(s, pid, q.kind, now);
  return finishLanding(s, now);
}

function drawCard(s, pid, deck, now) {
  const order = s.decks[deck];
  if (s.deckPos[deck] >= order.length) {
    s.decks[deck] = shuffled(order.length, s._rng || (() => 0));
    s.deckPos[deck] = 0;
  }
  const card = DECKS[deck][s.decks[deck][s.deckPos[deck]]];
  s.deckPos[deck] += 1;
  s.cardSeq += 1;
  s.lastCard = { seq: s.cardSeq, deck, id: card.id, by: pid };
  log(s, { k: 'card', by: pid, deck, card: card.id });
  if (card.gain) { gain(s, pid, card.gain); return finishLanding(s, now); }
  if (card.pay) return charge(s, pid, null, card.pay, now, { kind: 'land' }, 'cardpay');
  if (card.repairs) {
    let due = 0;
    for (const i of OWNABLE) {
      if (s.owner[i] !== pid) continue;
      const b = s.build[i] || 0;
      due += b === MALL ? card.repairs[1] : b * card.repairs[0];
    }
    return charge(s, pid, null, due, now, { kind: 'land' }, 'cardpay');
  }
  if (card.collectEach) {
    for (const p of activeIds(s)) {
      if (p === pid) continue;
      const n = Math.min(card.collectEach, Math.max(0, s.coins[p]));
      s.coins[p] -= n;
      gain(s, pid, n);
    }
    return finishLanding(s, now);
  }
  if (card.payEach) {
    const others = activeIds(s).filter((p) => p !== pid);
    return charge(s, pid, null, card.payEach * others.length, now, { kind: 'land' }, 'cardpay', others);
  }
  if (card.detention) return sendToDetention(s, pid, now);
  if (card.moveTo !== undefined) return moveTo(s, pid, card.moveTo, now);
  if (card.back) {
    const from = s.pos[pid];
    const to = (from - card.back + N_SQ) % N_SQ;
    s.pos[pid] = to;
    s.moveSeq += 1;
    s.lastMove = { seq: s.moveSeq, by: pid, from, to, steps: -card.back };
    return land(s, pid, now, 1);
  }
  if (card.nearestTransport) {
    const p = s.pos[pid];
    let best = TRANSPORT[0];
    for (const t of TRANSPORT) if (t > p) { best = t; break; }
    return moveTo(s, pid, best, now, 2);
  }
  return finishLanding(s, now);
}

function doRoll(s, pid, rng, now, auto) {
  const d1 = rollDie(rng), d2 = rollDie(rng);
  const dbl = d1 === d2;
  s.dice = [d1, d2];
  s.rollSeq += 1;
  s.lastRoll = { seq: s.rollSeq, by: pid, dice: [d1, d2], auto: !!auto };
  if (s.held[pid] != null) {
    if (dbl) {
      delete s.held[pid];
      s.rolledDouble = false;
      log(s, { k: 'freed', by: pid });
      return moveBy(s, pid, d1 + d2, now);
    }
    s.held[pid] += 1;
    if (s.held[pid] >= 3) {
      delete s.held[pid];
      s.rolledDouble = false;
      return charge(s, pid, null, FINE, now, { kind: 'move', steps: d1 + d2 }, 'fine');
    }
    s.rolledDouble = false;
    return setPhase(s, 'main', now);
  }
  if (dbl) {
    s.doubles += 1;
    if (s.doubles >= MAX_DOUBLES) { s.lastRoll.third = true; return sendToDetention(s, pid, now); }
  }
  s.rolledDouble = dbl;
  return moveBy(s, pid, d1 + d2, now);
}

function openAuction(s, now) {
  const sq = s.pending;
  s.pending = null;
  s.auction = { sq, high: 0, bidder: null, out: [], seq: (s.auction && s.auction.seq) || 0 };
  s.auctionSeq += 1;
  s.auction.seq = s.auctionSeq;
  log(s, { k: 'auction', by: s.turn, sq });
  s.phase = 'auction';
  s.deadline = now + AUCTION_OPEN_MS;
  return closeAuctionIfDone(s, now);
}

function auctionActors(s) {
  const a = s.auction;
  if (!a) return [];
  return activeIds(s).filter((p) => !a.out.includes(p) && p !== a.bidder);
}

function closeAuctionIfDone(s, now) {
  if (auctionActors(s).length) return s;
  return closeAuction(s, now);
}

function closeAuction(s, now) {
  const a = s.auction;
  s.auction = null;
  if (a && a.bidder != null && !s.out[a.bidder] && !s.gone[a.bidder] && s.coins[a.bidder] >= a.high) {
    s.coins[a.bidder] -= a.high;
    s.owner[a.sq] = a.bidder;
    log(s, { k: 'won', by: a.bidder, sq: a.sq, amount: a.high });
  } else if (a) {
    log(s, { k: 'unsold', sq: a.sq });
  }
  if (s.out[s.turn] || s.gone[s.turn]) return nextTurn(s, now);
  return finishLanding(s, now);
}

function transfer(s, side, from, to) {
  for (const i of side.sq) s.owner[i] = to;
  s.coins[from] -= side.coins;
  s.coins[to] += side.coins;
}

const isObj = (m) => m && typeof m === 'object' && !Array.isArray(m);
const sameKeys = (m, keys) => { const k = Object.keys(m); return k.length === keys.length && keys.every((x) => k.includes(x)); };
const MANAGE = ['build', 'sell', 'mortgage', 'unmortgage'];

// Who may act now.
function actorsOf(s) {
  if (s.phase === 'over') return [];
  if (s.phase === 'auction') return auctionActors(s);
  if (s.phase === 'trade') return s.trade ? [s.trade.waiting] : [];
  if (s.phase === 'debt') return s.debt ? [s.debt.by] : [];
  return s.turn ? [s.turn] : [];
}

function validateMove(s, pid, move) {
  if (s.phase === 'over') return 'game-over';
  if (!s.players.includes(pid) || s.gone[pid] || s.out[pid]) return 'not-a-player';
  if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
  if (!actorsOf(s).includes(pid)) return 'not-your-turn';
  const t = move.type;
  const ph = s.phase;
  if (MANAGE.includes(t)) {
    if (!sameKeys(move, ['type', 'sq'])) return 'bad-move';
    if (!['roll', 'main', 'buy', 'debt'].includes(ph)) return 'not-now';
    const i = move.sq;
    if (!Number.isInteger(i) || i < 0 || i >= N_SQ) return 'bad-square';
    if (ph === 'debt' && (t === 'build' || t === 'unmortgage')) return 'pay-debt-first';
    if (t === 'build') return canBuild(s, pid, i);
    if (t === 'sell') return canSell(s, pid, i);
    if (t === 'mortgage') return canMortgage(s, pid, i);
    return canUnmortgage(s, pid, i);
  }
  switch (t) {
    case 'roll':
      if (!sameKeys(move, ['type'])) return 'bad-move';
      return ph === 'roll' ? null : 'not-now';
    case 'payFine':
      if (!sameKeys(move, ['type'])) return 'bad-move';
      if (ph !== 'roll' || s.held[pid] == null) return 'not-now';
      return s.coins[pid] >= FINE ? null : 'no-coins';
    case 'buy':
      if (!sameKeys(move, ['type'])) return 'bad-move';
      if (ph !== 'buy') return 'not-now';
      return s.coins[pid] >= SQUARES[s.pending].price ? null : 'no-coins';
    case 'decline':
      if (!sameKeys(move, ['type'])) return 'bad-move';
      return ph === 'buy' ? null : 'not-now';
    case 'bid': {
      if (!sameKeys(move, ['type', 'amount'])) return 'bad-move';
      if (ph !== 'auction') return 'not-now';
      const a = move.amount;
      if (!Number.isInteger(a) || a <= 0) return 'bad-bid';
      if (a < (s.auction.high || 0) + MIN_BID_STEP) return 'bid-too-low';
      if (a > s.coins[pid]) return 'no-coins';
      return null;
    }
    case 'pass':
      if (!sameKeys(move, ['type'])) return 'bad-move';
      return ph === 'auction' ? null : 'not-now';
    case 'end':
      if (!sameKeys(move, ['type'])) return 'bad-move';
      return ph === 'main' ? null : 'not-now';
    case 'offer': {
      if (!sameKeys(move, ['type', 'to', 'give', 'get'])) return 'bad-move';
      if (ph !== 'roll' && ph !== 'main') return 'not-now';
      if (s.offers >= MAX_OFFERS_PER_TURN) return 'too-many-offers';
      if (typeof move.to !== 'string') return 'bad-partner';
      return checkTrade(s, pid, move.to, move.give, move.get);
    }
    case 'accept':
    case 'reject':
      if (!sameKeys(move, ['type'])) return 'bad-move';
      if (ph !== 'trade') return 'not-now';
      if (t === 'accept') return checkTrade(s, s.trade.from, s.trade.to, s.trade.give, s.trade.get);
      return null;
    case 'counter': {
      if (!sameKeys(move, ['type', 'give', 'get'])) return 'bad-move';
      if (ph !== 'trade') return 'not-now';
      if (s.trade.round >= MAX_COUNTERS) return 'no-more-counters';
      return checkTrade(s, pid, s.trade.from, move.give, move.get);
    }
    case 'pay':
      if (!sameKeys(move, ['type'])) return 'bad-move';
      if (ph !== 'debt') return 'not-now';
      return s.coins[pid] >= s.debt.amount ? null : 'no-coins';
    case 'bankrupt':
      if (!sameKeys(move, ['type'])) return 'bad-move';
      return ph === 'debt' ? null : 'not-now';
    default:
      return 'bad-move';
  }
}

function manage(s, pid, t, i) {
  const q = SQUARES[i];
  if (t === 'build') { s.coins[pid] -= q.shop; s.build[i] += 1; log(s, { k: 'build', by: pid, sq: i, n: s.build[i] }); }
  else if (t === 'sell') { s.build[i] -= 1; gain(s, pid, Math.floor(q.shop / 2)); log(s, { k: 'sell', by: pid, sq: i, n: s.build[i] }); }
  else if (t === 'mortgage') { s.mortgaged[i] = true; gain(s, pid, mortgageValue(i)); log(s, { k: 'mortgage', by: pid, sq: i }); }
  else { s.coins[pid] -= unmortgageCost(i); s.mortgaged[i] = false; log(s, { k: 'unmortgage', by: pid, sq: i }); }
  s.manageSeq += 1;
}

const normSide = (x) => ({ sq: x.sq.slice(), coins: x.coins });

// Mutating step without validation (apply validates first; tools/train-vyapari.mjs calls it directly
// with moves from the bots, which are legal by construction).
export function stepInPlace(s, pid, move, rng = () => 0, now = 0) {
  s._rng = rng;
  try {
    return step(s, pid, move, rng, now);
  } finally {
    delete s._rng;
  }
}

function step(s, pid, move, rng, now) {
  const t = move.type;
  if (s.phase !== 'auction' && s.phase !== 'trade') { s.timeouts[pid] = 0; s.away[pid] = false; }
  if (MANAGE.includes(t)) {
    manage(s, pid, t, move.sq);
    if (s.phase !== 'debt' && s.phase !== 'buy') s.deadline = Math.max(s.deadline || 0, now + phaseMs(s, pid, s.phase) / 2);
    return s;
  }
  switch (t) {
    case 'roll': return doRoll(s, pid, rng, now, false);
    case 'payFine':
      s.coins[pid] -= FINE;
      delete s.held[pid];
      log(s, { k: 'fine', by: pid, amount: FINE });
      return doRoll(s, pid, rng, now, false);
    case 'buy': {
      const i = s.pending;
      s.coins[pid] -= SQUARES[i].price;
      s.owner[i] = pid;
      s.pending = null;
      log(s, { k: 'bought', by: pid, sq: i, amount: SQUARES[i].price });
      return finishLanding(s, now);
    }
    case 'decline': return openAuction(s, now);
    case 'bid':
      s.auction.high = move.amount;
      s.auction.bidder = pid;
      s.auction.out = s.auction.out.filter((p) => p !== pid);
      s.auction.bids = (s.auction.bids || 0) + 1;
      s.deadline = now + AUCTION_BID_MS;
      return closeAuctionIfDone(s, now);
    case 'pass':
      s.auction.out.push(pid);
      return closeAuctionIfDone(s, now);
    case 'end': return nextTurn(s, now);
    case 'offer':
      s.offers += 1;
      s.tradeSeq += 1;
      s.trade = { seq: s.tradeSeq, from: pid, to: move.to, give: normSide(move.give), get: normSide(move.get), waiting: move.to, round: 0, resume: s.phase, owner: pid };
      log(s, { k: 'offer', by: pid, to: move.to });
      s.phase = 'trade';
      s.deadline = now + TRADE_MS;
      return s;
    case 'counter': {
      const tr = s.trade;
      s.trade = { seq: tr.seq, from: pid, to: tr.from, give: normSide(move.give), get: normSide(move.get), waiting: tr.from, round: tr.round + 1, resume: tr.resume, owner: tr.owner };
      log(s, { k: 'counter', by: pid, to: tr.from });
      s.deadline = now + TRADE_MS;
      return s;
    }
    case 'accept': {
      const tr = s.trade;
      transfer(s, tr.give, tr.from, tr.to);
      transfer(s, tr.get, tr.to, tr.from);
      remember(s, { turnNo: s.turnNo, from: tr.from, to: tr.to, ok: true });
      log(s, { k: 'traded', by: tr.from, to: tr.to });
      s.trade = null;
      return setPhase(s, tr.resume, now);
    }
    case 'reject': {
      const tr = s.trade;
      remember(s, { turnNo: s.turnNo, from: tr.owner, to: tr.owner === tr.from ? tr.to : tr.from, ok: false });
      log(s, { k: 'rejected', by: pid, to: tr.from });
      s.trade = null;
      return setPhase(s, tr.resume, now);
    }
    case 'pay': {
      const d = s.debt;
      s.debt = null;
      return charge(s, pid, d.to, d.amount, now, d.after, d.reason, d.split);
    }
    case 'bankrupt': {
      const d = s.debt;
      return bankrupt(s, pid, d.to, now, d.split);
    }
    default: return s;
  }
}

// Raise coins for a debt: sell shops (most built region first), then mortgage the cheapest squares.
export function autoRaise(s, pid, need) {
  const moves = [];
  const t = clone({ owner: s.owner, build: s.build, mortgaged: s.mortgaged, coins: s.coins, out: s.out, gone: s.gone, players: s.players });
  let guard = 0;
  while (t.coins[pid] < need && guard++ < 100) {
    let mv = null;
    const sells = OWNABLE.filter((i) => canSell(t, pid, i) === null).sort((a, b) => t.build[b] - t.build[a] || SQUARES[a].price - SQUARES[b].price);
    if (sells.length) mv = { type: 'sell', sq: sells[0] };
    else {
      const morts = OWNABLE.filter((i) => canMortgage(t, pid, i) === null).sort((a, b) => SQUARES[a].price - SQUARES[b].price);
      if (morts.length) mv = { type: 'mortgage', sq: morts[0] };
    }
    if (!mv) break;
    const q = SQUARES[mv.sq];
    if (mv.type === 'sell') { t.build[mv.sq] -= 1; t.coins[pid] += Math.floor(q.shop / 2); }
    else { t.mortgaged[mv.sq] = true; t.coins[pid] += mortgageValue(mv.sq); }
    moves.push(mv);
  }
  return moves;
}

const game = {
  id: 'vyapari',
  minPlayers: 2,
  maxPlayers: 6,
  options: OPTIONS,

  setup({ players, options = {}, rng = () => 0, now = 0 }) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 6) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    const opts = {
      length: pickOption('length', options.length),
      startCoins: pickOption('startCoins', options.startCoins),
      turnTime: pickOption('turnTime', options.turnTime),
    };
    const per = (v) => Object.fromEntries(ids.map((p) => [p, typeof v === 'function' ? v(p) : v]));
    const s = {
      players: ids,
      tokens: Object.fromEntries(ids.map((p, i) => [p, TOKENS[i]])),
      options: opts,
      coins: per(opts.startCoins),
      pos: per(0),
      owner: Array(N_SQ).fill(null),
      build: Array(N_SQ).fill(0),
      mortgaged: Array(N_SQ).fill(false),
      held: {},
      out: per(false),
      gone: per(false),
      away: per(false),
      timeouts: per(0),
      turn: ids[0],
      turnNo: 0,
      phase: 'roll',
      doubles: 0,
      rolledDouble: false,
      dice: null,
      rollSeq: 0,
      moveSeq: 0,
      cardSeq: 0,
      auctionSeq: 0,
      tradeSeq: 0,
      manageSeq: 0,
      logSeq: 0,
      lastRoll: null,
      lastMove: null,
      lastCard: null,
      pending: null,
      auction: null,
      trade: null,
      debt: null,
      offers: 0,
      history: [],
      log: [],
      decks: { bazaar: shuffled(BAZAAR.length, rng), yatra: shuffled(YATRA.length, rng) },
      deckPos: { bazaar: 0, yatra: 0 },
      ranks: [],
      winner: null,
      finalWorth: null,
      endReason: null,
      startedAt: now,
      endsAt: opts.length === 'classic' ? null : now + opts.length * 60000,
      deadline: null,
    };
    return setPhase(s, 'roll', now, ids[0]);
  },

  // Nothing is secret in Vyapari except the order of the two card decks.
  view(state) {
    const v = clone(state);
    delete v.decks;
    v.deckLeft = { bazaar: BAZAAR.length - state.deckPos.bazaar, yatra: YATRA.length - state.deckPos.yatra };
    delete v.deckPos;
    v.worth = Object.fromEntries(state.players.map((p) => [p, netWorth(state, p)]));
    v.history = state.history.slice(-12);
    return v;
  },

  actors(state) { return actorsOf(state); },

  validate(state, playerId, move) { return validateMove(state, playerId, move); },

  apply(state, playerId, move, { rng = () => 0, now = 0 } = {}) {
    const err = validateMove(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    // Re-check timed end first: a move after the clock ran out ends the game instead.
    if (s.endsAt != null && now >= s.endsAt) return endGame(s, 'time');
    return stepInPlace(s, playerId, move, rng, now);
  },

  deadline(state) {
    if (state.phase === 'over') return null;
    if (state.endsAt != null) return Math.min(state.deadline ?? Infinity, state.endsAt);
    return state.deadline;
  },

  // Timeouts: roll for the player, decline purchases (they go to auction), end the turn, close the
  // auction, reject an unanswered trade, raise coins and pay (or go bankrupt) for a debt.
  onDeadline(state, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over') return state;
    const s = clone(state);
    if (s.endsAt != null && now >= s.endsAt) return endGame(s, 'time');
    if (s.deadline == null || now < s.deadline) return s;
    s._rng = rng;
    try {
      return timeout(s, rng, now);
    } finally {
      delete s._rng;
    }
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = {};
    for (const p of state.players) scores[p] = state.finalWorth ? state.finalWorth[p] : netWorth(state, p);
    return { winners: state.winner ? [state.winner] : [], draw: false, scores, ranks: state.ranks.slice() };
  },

  // A player who leaves: their squares go back to the bank (unbuilt, unmortgaged), coins are gone.
  removePlayer(state, playerId, { rng = () => 0, now = 0 } = {}) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.gone[playerId]) return state;
    const s = clone(state);
    s._rng = rng;
    try {
      const wasOut = s.out[playerId];
      s.gone[playerId] = true;
      if (!wasOut) {
        for (const i of OWNABLE) if (s.owner[i] === playerId) { s.owner[i] = null; s.build[i] = 0; s.mortgaged[i] = false; }
        s.coins[playerId] = 0;
        delete s.held[playerId];
        log(s, { k: 'left', by: playerId });
      }
      if (activeIds(s).length <= 1) return endGame(s, 'last');
      if (s.turn === playerId) {
        s.auction = null; s.trade = null; s.debt = null; s.pending = null;
        return nextTurn(s, now);
      }
      if (s.phase === 'auction' && s.auction) {
        if (s.auction.bidder === playerId) { s.auction.bidder = null; s.auction.high = 0; }
        s.auction.out = s.auction.out.filter((p) => p !== playerId);
        return closeAuctionIfDone(s, now);
      }
      if (s.phase === 'trade' && s.trade && (s.trade.from === playerId || s.trade.to === playerId)) {
        const resume = s.trade.resume;
        s.trade = null;
        return setPhase(s, resume, now);
      }
      if (s.phase === 'debt' && s.debt) {
        if (s.debt.to === playerId) s.debt.to = null;
        if (s.debt.split) s.debt.split = s.debt.split.filter((p) => p !== playerId);
      }
      return s;
    } finally {
      delete s._rng;
    }
  },
};

function timeout(s, rng, now) {
  const ph = s.phase;
  if (ph === 'auction') return closeAuction(s, now);
  if (ph === 'trade') {
    const tr = s.trade;
    remember(s, { turnNo: s.turnNo, from: tr.owner, to: tr.owner === tr.from ? tr.to : tr.from, ok: false });
    log(s, { k: 'rejected', by: tr.waiting, to: tr.from, auto: true });
    s.trade = null;
    return setPhase(s, tr.resume, now);
  }
  const pid = ph === 'debt' ? s.debt.by : s.turn;
  s.timeouts[pid] += 1;
  if (s.timeouts[pid] >= AWAY_AFTER) s.away[pid] = true;
  if (ph === 'roll') return doRoll(s, pid, rng, now, true);
  if (ph === 'buy') return openAuction(s, now);
  if (ph === 'main') return nextTurn(s, now);
  if (ph === 'debt') {
    const d = s.debt;
    for (const mv of autoRaise(s, pid, d.amount)) manage(s, pid, mv.type, mv.sq);
    if (s.coins[pid] >= d.amount) { s.debt = null; return charge(s, pid, d.to, d.amount, now, d.after, d.reason, d.split); }
    return bankrupt(s, pid, d.to, now, d.split);
  }
  return s;
}

export default game;
