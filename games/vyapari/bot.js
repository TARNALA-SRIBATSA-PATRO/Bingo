// Vyapari bots. All levels read only their own view (nothing in it is secret except the deck order,
// which the view does not carry). One decision per call, well under 100 ms.
//   easy    buys most things it can afford, bids low, builds now and then, never offers trades
//   medium  the valuation and negotiation policy with hand-set weights
//   hard    the same policy with weights tuned by self-play (tools/train-vyapari.mjs -> policy.json);
//           one on one, where those weights lose to medium, it instead chases whole regions harder
//           and mortgages idle squares to put shops on them
import policy from './policy.json' with { type: 'json' };
import {
  SQUARES, REGIONS, OWNABLE, TRANSPORT, UTILS, N_SQ, FINE, MIN_BID_STEP, MAX_COUNTERS,
  canBuild, canSell, canMortgage, canUnmortgage, checkTrade, rentFor, regionBuilt, unmortgageCost,
  mortgageValue, ownsRegion, activeIds,
} from './index.js';

// Weights. Every key is tuned by training; DEFAULT is the medium bot.
export const KEYS = [
  'reserve', 'dangerK', 'buyStretch', 'regionPartial', 'regionComplete', 'blockBonus', 'transportK',
  'auctionK', 'buildReserve', 'tradePremium', 'acceptMargin', 'denyK', 'finePayEarly', 'unmortgageK', 'buildTo',
];
export const DEFAULT = {
  reserve: 120, dangerK: 0.5, buyStretch: 1.2, regionPartial: 0.3, regionComplete: 1.0, blockBonus: 0.4,
  transportK: 0.25, auctionK: 0.9, buildReserve: 100, tradePremium: 1.4, acceptMargin: 40, denyK: 1.2,
  finePayEarly: 0.45, unmortgageK: 2.0, buildTo: 3,
};
export const RANGES = {
  reserve: [0, 400], dangerK: [0, 1.5], buyStretch: [0.6, 2.5], regionPartial: [0, 1.2], regionComplete: [0, 3],
  blockBonus: [0, 1.5], transportK: [0, 1], auctionK: [0.4, 1.6], buildReserve: [0, 400], tradePremium: [1, 3],
  acceptMargin: [0, 200], denyK: [0.5, 3], finePayEarly: [0, 1], unmortgageK: [1, 4], buildTo: [1, 5],
};
const HARD = { ...DEFAULT, ...(policy && policy.weights ? policy.weights : {}) };
// Measured over 3000 two-player games: DUEL beats medium about 59 to 41, the four-player weights
// only 47 to 53.
const DUEL = { ...DEFAULT, regionComplete: 3, fund: 0.3 };
export const weightsFor = (difficulty, players = 4) => (difficulty !== 'hard' ? DEFAULT : players === 2 ? DUEL : HARD);

const r01 = (rng) => Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
const think = (rng, lo, hi) => Math.round(lo + r01(rng) * (hi - lo));
const regionPrice = (r) => REGIONS[r].sq.reduce((a, i) => a + SQUARES[i].price, 0);
const round10 = (n) => Math.max(0, Math.round(n / 10) * 10);

// Highest rent an opponent's square 2..12 ahead could charge: keep that much cash in hand.
function danger(v, me) {
  const p = v.pos[me];
  let worst = 0;
  for (let d = 2; d <= 12; d++) {
    const i = (p + d) % N_SQ;
    const o = v.owner[i];
    if (o == null || o === me) continue;
    worst = Math.max(worst, rentFor(v, i, d));
  }
  return worst;
}
const reserveOf = (v, me, W) => W.reserve + W.dangerK * danger(v, me);

// Value to `me` of owning square i (as if it were added to what `me` owns now).
export function valueSq(v, me, i, W) {
  const q = SQUARES[i];
  let val = q.price;
  if (q.kind === 'city') {
    const sqs = REGIONS[q.region].sq.filter((j) => j !== i);
    const mine = sqs.filter((j) => v.owner[j] === me).length;
    const owners = new Set(sqs.map((j) => v.owner[j]).filter((o) => o != null && o !== me));
    if (mine === sqs.length) val += W.regionComplete * regionPrice(q.region);
    else val += W.regionPartial * q.price * mine;
    if (owners.size === 1 && sqs.every((j) => v.owner[j] != null && v.owner[j] !== me)) val += W.blockBonus * regionPrice(q.region);
  } else if (q.kind === 'rail' || q.kind === 'air') {
    const n = TRANSPORT.filter((j) => j !== i && v.owner[j] === me).length;
    val *= 1 + W.transportK * n;
  } else {
    const n = UTILS.filter((j) => j !== i && v.owner[j] === me).length;
    val *= 0.75 + 0.35 * n;
  }
  return val;
}

// Worth of everything `pid` owns under a (possibly hypothetical) owner map, for trade decisions.
export function holdingValue(owner, mortgaged, pid, W) {
  let val = 0;
  for (const i of OWNABLE) if (owner[i] === pid) val += mortgaged[i] ? SQUARES[i].price * 0.5 : SQUARES[i].price;
  for (const r of Object.keys(REGIONS)) {
    const sqs = REGIONS[r].sq;
    const n = sqs.filter((j) => owner[j] === pid).length;
    if (n === sqs.length) val += W.regionComplete * regionPrice(r) * 1.4;
    else if (n > 1) val += W.regionPartial * regionPrice(r) * 0.3;
  }
  const t = TRANSPORT.filter((j) => owner[j] === pid).length;
  if (t > 1) val += W.transportK * 120 * (t - 1) * t;
  return val;
}

// How good is the trade (from gives `give` to to, to gives `get` to from) for `me` (from or to)?
export function tradeScore(v, me, from, to, give, get, W) {
  const after = v.owner.slice();
  for (const i of give.sq) after[i] = to;
  for (const i of get.sq) after[i] = from;
  const other = me === from ? to : from;
  const coinsIn = me === from ? get.coins - give.coins : give.coins - get.coins;
  const mine = holdingValue(after, v.mortgaged, me, W) - holdingValue(v.owner, v.mortgaged, me, W) + coinsIn;
  const theirs = holdingValue(after, v.mortgaged, other, W) - holdingValue(v.owner, v.mortgaged, other, W) - coinsIn;
  // With more players at the table, a partner's gain matters less: the others fall behind too.
  const rivals = Math.max(1, activeIds(v).length - 1);
  return mine - (W.denyK / rivals) * Math.max(0, theirs);
}

// The cheapest offer that the partner (judged with the medium weights) would take and that still
// pays for `me`: get a missing square of a region `me` nearly owns.
export function findOffer(v, me, W) {
  if (v.offers > 0) return null;
  const recent = (v.history || []).filter((h) => h.from === me && !h.ok && v.turnNo - h.turnNo < v.players.length * 3);
  const cash = v.coins[me] - reserveOf(v, me, W);
  let best = null;
  for (const r of Object.keys(REGIONS)) {
    if (regionBuilt(v, r)) continue;
    const sqs = REGIONS[r].sq;
    const missing = sqs.filter((j) => v.owner[j] !== me);
    if (missing.length !== 1 || sqs.length - missing.length < 1) continue;
    const j = missing[0];
    const partner = v.owner[j];
    if (partner == null || v.out[partner] || v.gone[partner]) continue;
    if (recent.some((h) => h.to === partner)) continue;
    // Something to sweeten: one of my squares that does not finish a region for the partner.
    const spare = OWNABLE.filter((i) => v.owner[i] === me && !REGIONS[r].sq.includes(i) && !(SQUARES[i].region && regionBuilt(v, SQUARES[i].region)))
      .filter((i) => {
        const reg = SQUARES[i].region;
        return !reg || REGIONS[reg].sq.filter((k) => k !== i).some((k) => v.owner[k] !== partner);
      })
      .sort((a, b) => SQUARES[a].price - SQUARES[b].price);
    const tries = [];
    // A swap where both sides finish a region is the classic fair deal.
    const swap = OWNABLE.find((i) => v.owner[i] === me && SQUARES[i].region && SQUARES[i].region !== r && !regionBuilt(v, SQUARES[i].region)
      && REGIONS[SQUARES[i].region].sq.every((k) => k === i || v.owner[k] === partner));
    if (swap != null) for (const c of [0, 50, 100]) tries.push({ sq: [swap], coins: c });
    for (const k of [1, 1.4, 1.9, 2.5, 3.2, 4]) tries.push({ sq: [], coins: round10(SQUARES[j].price * k * W.tradePremium) });
    if (spare.length) for (const k of [0.3, 0.8, 1.3]) tries.push({ sq: [spare[0]], coins: round10(SQUARES[j].price * k) });
    for (const give of tries) {
      if (give.coins > cash || give.coins > v.coins[me]) continue;
      const get = { sq: [j], coins: 0 };
      if (checkTrade(v, me, partner, give, get)) continue;
      const mine = tradeScore(v, me, me, partner, give, get, W);
      const theirs = tradeScore(v, partner, me, partner, give, get, DEFAULT);
      if (mine <= 20 || theirs < DEFAULT.acceptMargin) continue;
      const cost = give.coins + give.sq.reduce((a, i) => a + SQUARES[i].price, 0);
      if (!best || cost < best.cost) best = { cost, move: { type: 'offer', to: partner, give, get } };
      break;
    }
  }
  return best ? best.move : null;
}

function bestBuild(v, me, W, budget) {
  const target = Math.max(1, Math.round(W.buildTo));
  let best = null;
  for (const r of Object.keys(REGIONS)) {
    if (!ownsRegion(v, me, r)) continue;
    for (const i of REGIONS[r].sq) {
      if (canBuild(v, me, i)) continue;
      const q = SQUARES[i];
      const b = v.build[i];
      // Past the target height only with plenty of coins to spare.
      const cost = b >= target ? q.shop + 300 : q.shop;
      if (cost > budget) continue;
      const sc = (q.rent[b + 1] - q.rent[b]) / q.shop - (b >= target ? 1 : 0);
      if (!best || sc > best.sc) best = { sc, i };
    }
  }
  return best ? best.i : null;
}

function bestUnmortgage(v, me, W, budget) {
  let best = null;
  for (const i of OWNABLE) {
    if (canUnmortgage(v, me, i)) continue;
    const cost = unmortgageCost(i);
    if (cost * W.unmortgageK > budget) continue;
    const r = SQUARES[i].region;
    const sc = (r && ownsRegion(v, me, r) ? 1000 : 0) + SQUARES[i].price;
    if (!best || sc > best.sc) best = { sc, i };
  }
  return best ? best.i : null;
}

// One step towards paying `need`: mortgage loose squares first, then sell shops, then the rest.
export function raiseStep(v, me, need) {
  if (v.coins[me] >= need) return null;
  const loose = OWNABLE.filter((i) => canMortgage(v, me, i) === null && !(SQUARES[i].region && ownsRegion(v, me, SQUARES[i].region)))
    .sort((a, b) => mortgageValue(a) - mortgageValue(b));
  if (loose.length) return { type: 'mortgage', sq: loose[0] };
  const sells = OWNABLE.filter((i) => canSell(v, me, i) === null).sort((a, b) => SQUARES[a].shop - SQUARES[b].shop);
  if (sells.length) return { type: 'sell', sq: sells[0] };
  const rest = OWNABLE.filter((i) => canMortgage(v, me, i) === null).sort((a, b) => mortgageValue(a) - mortgageValue(b));
  if (rest.length) return { type: 'mortgage', sq: rest[0] };
  return null;
}

// Turn idle squares into shops: mortgage a loose square when that pays for the next shop on a
// region this bot holds and the cash left still covers part of the likely rent (W.fund of it).
function fundBuild(v, me, W) {
  const floor = W.fund * danger(v, me);
  const want = bestBuild(v, me, W, Infinity);
  if (want == null || v.build[want] >= 3) return null;
  const short = SQUARES[want].shop + floor - v.coins[me];
  if (short <= 0) return { type: 'build', sq: want };
  const loose = OWNABLE.filter((i) => canMortgage(v, me, i) === null && !(SQUARES[i].region && ownsRegion(v, me, SQUARES[i].region)))
    .sort((a, b) => mortgageValue(a) - mortgageValue(b));
  if (loose.reduce((a, i) => a + mortgageValue(i), 0) < short) return null;
  return { type: 'mortgage', sq: loose[0] };
}

// Manage between rolls: unmortgage, build, offer one trade a turn. null when there is nothing to do.
function manageStep(v, me, W, difficulty, rng) {
  const reserve = reserveOf(v, me, W);
  const spare = v.coins[me] - reserve;
  if (difficulty === 'easy') {
    if (r01(rng) < 0.35) {
      for (const r of Object.keys(REGIONS)) for (const i of REGIONS[r].sq) if (!canBuild(v, me, i) && v.coins[me] - SQUARES[i].shop > 150) return { type: 'build', sq: i };
    }
    return null;
  }
  // While shops are still being funded, do not buy back what was just mortgaged for them.
  const f = W.fund ? fundBuild(v, me, W) : null;
  if (f) return f;
  const um = bestUnmortgage(v, me, W, spare);
  if (um != null) return { type: 'unmortgage', sq: um };
  const b = bestBuild(v, me, W, v.coins[me] - W.buildReserve - W.dangerK * danger(v, me) * 0.5);
  if (b != null) return { type: 'build', sq: b };
  if (v.offers === 0) {
    const off = findOffer(v, me, W);
    if (off) return off;
  }
  return null;
}

function respond(v, me, W, difficulty) {
  const tr = v.trade;
  if (difficulty === 'easy') {
    const val = (side) => side.sq.reduce((a, i) => a + SQUARES[i].price, 0) + side.coins;
    return { type: val(tr.give) >= val(tr.get) * 1.1 ? 'accept' : 'reject' };
  }
  const sc = tradeScore(v, me, tr.from, tr.to, tr.give, tr.get, W);
  if (sc >= W.acceptMargin) return { type: 'accept' };
  // Ask for more coins once or twice, if the gap is fair and the partner can pay.
  if (tr.round < Math.min(2, MAX_COUNTERS) && sc > -400) {
    const extra = round10(W.acceptMargin - sc + 20);
    const partner = tr.from;
    const give = { sq: tr.get.sq.slice(), coins: tr.get.coins };
    const get = { sq: tr.give.sq.slice(), coins: tr.give.coins + extra };
    if (give.coins >= extra) { give.coins -= extra; get.coins = tr.give.coins; }
    if (!checkTrade(v, me, partner, give, get) && get.coins <= v.coins[partner]) return { type: 'counter', give, get };
  }
  return { type: 'reject' };
}

export function decide(v, me, difficulty = 'medium', rng = () => 0.5, W = weightsFor(difficulty, v.players.length)) {
  const ph = v.phase;
  if (ph === 'debt') {
    const need = v.debt.amount;
    const step = raiseStep(v, me, need);
    if (v.coins[me] >= need) return { type: 'pay' };
    return step || { type: 'bankrupt' };
  }
  if (ph === 'trade') return respond(v, me, W, difficulty);
  if (ph === 'auction') {
    const a = v.auction;
    const nextBid = (a.high || 0) + MIN_BID_STEP;
    let limit;
    if (difficulty === 'easy') limit = SQUARES[a.sq].price * (0.35 + 0.3 * r01(rng));
    else limit = Math.min(valueSq(v, me, a.sq, W) * W.auctionK, v.coins[me] - reserveOf(v, me, W) * 0.5);
    limit = Math.min(limit, v.coins[me]);
    if (nextBid > limit) return { type: 'pass' };
    // Jump bids keep auctions short.
    const step = Math.max(MIN_BID_STEP, round10(SQUARES[a.sq].price * 0.1));
    const bid = Math.min(Math.floor(limit), Math.max(nextBid, (a.high || 0) + step));
    return bid >= nextBid ? { type: 'bid', amount: bid } : { type: 'pass' };
  }
  if (ph === 'buy') {
    const i = v.pending;
    const price = SQUARES[i].price;
    if (difficulty === 'easy') return { type: v.coins[me] >= price && r01(rng) < 0.55 ? 'buy' : 'decline' };
    const val = valueSq(v, me, i, W);
    const reserve = reserveOf(v, me, W);
    if (v.coins[me] >= price && (v.coins[me] - price >= reserve || (val >= price * W.buyStretch && v.coins[me] - price >= reserve * 0.3))) return { type: 'buy' };
    return { type: 'decline' };
  }
  if (ph === 'roll') {
    if (v.held[me] != null) {
      const unowned = OWNABLE.filter((i) => v.owner[i] == null).length / OWNABLE.length;
      if (v.coins[me] >= FINE + 100 && (difficulty === 'easy' ? r01(rng) < 0.5 : unowned > W.finePayEarly)) return { type: 'payFine' };
    }
    const m = manageStep(v, me, W, difficulty, rng);
    return m || { type: 'roll' };
  }
  if (ph === 'main') {
    const m = manageStep(v, me, W, difficulty, rng);
    return m || { type: 'end' };
  }
  return null;
}

export function botMove(view, botId, difficulty = 'medium', rng = () => 0.5) {
  if (!view || view.phase === 'over') return { move: null, thinkMs: 0 };
  const acting = view.phase === 'auction'
    ? activeIds(view).includes(botId) && !view.auction.out.includes(botId) && view.auction.bidder !== botId
    : view.phase === 'trade' ? view.trade && view.trade.waiting === botId
      : view.phase === 'debt' ? view.debt && view.debt.by === botId
        : view.turn === botId;
  if (!acting) return { move: null, thinkMs: 0 };
  const move = decide(view, botId, difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium', rng);
  if (!move) return { move: null, thinkMs: 0 };
  const quick = move.type === 'pass' || move.type === 'bid' || ['build', 'sell', 'mortgage', 'unmortgage', 'pay'].includes(move.type);
  return { move, thinkMs: quick ? think(rng, 350, 750) : think(rng, 550, 1100) };
}
