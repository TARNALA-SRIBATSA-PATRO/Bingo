// Math Duel bot. It never sees the answer: it parses the question tokens in its own view and
// solves them. What makes it human-like is a learned response-time and error model
// (policy.json, fitted by tools/train-math.mjs so each difficulty lands on a target win rate
// against a simulated population of human players).
import POLICY from './policy.json' with { type: 'json' };

export { POLICY };

// --- solver ---------------------------------------------------------------------------------
// expr   := term (('+' | '−') term)*
// term   := pct (('×' | '÷') pct)*
// pct    := post ('%' post)?          p % n = p * n / 100
// post   := atom '²'*
// atom   := integer | '(' expr ')'
export function solve(tokens) {
  if (!Array.isArray(tokens) || tokens.length === 0 || tokens.length > 32) return null;
  let i = 0;
  const peek = () => tokens[i];
  const num = (t) => typeof t === 'number' && Number.isSafeInteger(t);
  function atom() {
    const t = tokens[i];
    if (num(t)) { i += 1; return t; }
    if (t === '(') {
      i += 1;
      const v = expr();
      if (tokens[i] !== ')') throw new Error('paren');
      i += 1;
      return v;
    }
    throw new Error('atom');
  }
  function post() {
    let v = atom();
    while (peek() === '²') { i += 1; v *= v; }
    return v;
  }
  function pct() {
    let v = post();
    if (peek() === '%') { i += 1; v = (v * post()) / 100; }
    return v;
  }
  function term() {
    let v = pct();
    while (peek() === '×' || peek() === '÷') {
      const op = tokens[i]; i += 1;
      const r = pct();
      v = op === '×' ? v * r : v / r;
    }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '−') {
      const op = tokens[i]; i += 1;
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  try {
    const v = expr();
    if (i !== tokens.length || !Number.isFinite(v)) return null;
    return Math.round(v);
  } catch {
    return null;
  }
}

// What kind of question this is, judged from the tokens alone (drives speed and error odds).
export function classify(tokens) {
  const ops = tokens.filter((t) => typeof t === 'string' && t !== '(' && t !== ')');
  const nums = tokens.filter((t) => typeof t === 'number');
  const size = Math.log10(Math.max(1, ...nums.map(Math.abs)) + 1);
  let kind;
  if (ops.includes('%')) kind = 'pct';
  else if (ops.length >= 2) kind = 'two';
  else if (ops[0] === '²') kind = 'square';
  else if (ops[0] === '×') kind = 'mul';
  else if (ops[0] === '÷') kind = 'div';
  else if (ops[0] === '−') kind = 'sub';
  else kind = 'add';
  return { kind, size };
}

export function gauss(rng) {
  const u = Math.max(1e-9, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Response time (ms) and error probability for one question under a parameter set.
export function sampleResponse(tokens, params, base, rng) {
  const { kind, size } = classify(tokens);
  const op = base.ops[kind] || base.ops.two;
  const logMs = Math.log(op.ms) + base.sizeCoef * (size - 1) + params.speed + base.sigma * gauss(rng);
  const ms = base.readMs + Math.exp(logMs);
  const pErr = Math.min(0.6, Math.max(0, op.err * Math.exp(params.err)));
  return { ms, wrong: rng() < pErr, kind };
}

// A believable slip: off by one or two, a tens slip, a neighbour times-table entry.
export function slip(tokens, answer, kind, rng) {
  const nums = tokens.filter((t) => typeof t === 'number');
  const c = [answer + 1, answer - 1, answer + 2, answer - 2];
  if (answer >= 10) c.push(answer + 10, answer - 10);
  if (kind === 'mul' || kind === 'two') {
    const a = Math.min(...nums.filter((n) => n > 1));
    if (Number.isFinite(a)) c.push(answer + a, answer - a);
  }
  if (kind === 'square') c.push(answer + nums[0], answer - nums[0]);
  if (kind === 'pct' && answer > 0 && answer < 100) c.push(answer * 10); // misplaced decimal
  const ok = c.filter((v) => v !== answer && v >= 0 && Number.isSafeInteger(v));
  return ok.length ? ok[Math.floor(rng() * ok.length)] : answer + 1;
}

export function botMove(view, botId, difficulty, rng, policy = POLICY) {
  const tokens = view?.q?.expr;
  const limitMs = (view?.timeLimit || 15) * 1000;
  const answer = solve(tokens);
  if (answer === null) return { move: { answer: 0 }, thinkMs: 1500 };
  const params = policy.difficulty[difficulty] || policy.difficulty.medium;
  const r = sampleResponse(tokens, params, policy.base, rng);
  const value = r.wrong ? slip(tokens, answer, r.kind, rng) : answer;
  // The engine starts the clock when the question appears; stay inside the time limit.
  const thinkMs = Math.round(Math.min(limitMs - 400, Math.max(700, r.ms)));
  return { move: { answer: value }, thinkMs };
}
