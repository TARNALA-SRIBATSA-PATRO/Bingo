import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { REACTIONS, reactionLabel } from '../../utils/chat';
import { ReactionBursts } from '../../components/ReactionBurst';
import useBackClosable from '../../hooks/useBackClosable';
import { useT, tServer } from '../../i18n';
import { play } from './sound';
import '../../components/ReactionBurst.css';
import './feel.css';

const calm = () => typeof window !== 'undefined' && (
  document.documentElement.classList.contains('lite') ||
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
);

// "Your turn" pill that drops over the top of the board and fades. Absolutely placed: no layout shift.
export function TurnBanner({ flash }) {
  const t = useT();
  if (!flash) return null;
  return (
    <div className="fx-turn" key={flash} aria-hidden="true">
      <span className="fx-turn-pill rl-mat rl-brass rl-plaque rl-engrave">{t('room.yourTurn')}</span>
    </div>
  );
}

// The badge inside the result sheet: a trophy with three stars for a win, a medal for a loss,
// two halves for a draw.
export function ResultBadge({ kind }) {
  if (kind === 'win') {
    return (
      <span className="fx-badge is-win">
        <span className="fx-stars" aria-hidden="true">
          {[0, 1, 2].map(i => (
            <svg key={i} className={`fx-star s${i}`} viewBox="0 0 24 24" width={i === 1 ? 22 : 16} height={i === 1 ? 22 : 16} focusable="false">
              <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z" />
            </svg>
          ))}
        </span>
        <svg className="fx-trophy" viewBox="0 0 48 48" width="40" height="40" focusable="false" aria-hidden="true">
          <path className="fx-cup" d="M14 6h20v12c0 6.6-4.5 11-10 11s-10-4.4-10-11z" />
          <path className="fx-handles" d="M14 10H7.5c0 6 2.8 9.4 7.4 10M34 10h6.5c0 6-2.8 9.4-7.4 10" fill="none" />
          <path className="fx-stem" d="M21 29h6v6h-6z" />
          <path className="fx-base" d="M15 35h18a2 2 0 0 1 2 2v5H13v-5a2 2 0 0 1 2-2z" />
          <path className="fx-shine" d="M19 10v8c0 2 1 4 2.5 5" fill="none" />
        </svg>
      </span>
    );
  }
  if (kind === 'draw') {
    return (
      <span className="fx-badge is-draw">
        <svg viewBox="0 0 48 48" width="38" height="38" focusable="false" aria-hidden="true">
          <circle cx="24" cy="24" r="15" fill="none" strokeWidth="3" />
          <path d="M24 9a15 15 0 0 0 0 30z" className="fx-half" />
        </svg>
      </span>
    );
  }
  return (
    <span className="fx-badge is-lose">
      <svg viewBox="0 0 48 48" width="38" height="38" focusable="false" aria-hidden="true">
        <path className="fx-ribbon" d="M16 4h7l3 12h-7zM32 4h-7l-3 12h7z" />
        <circle className="fx-medal" cx="24" cy="30" r="12" />
        <circle className="fx-medal-in" cx="24" cy="30" r="7.5" fill="none" />
      </svg>
    </span>
  );
}

// A quick burst of paper from two sides (~1.2 s), on a canvas above everything. Skipped for reduced
// motion and lite mode. Removes itself when done.
export function Celebration({ duration = 1200 }) {
  const ref = useRef(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || calm()) { setDone(true); return undefined; }
    // Read each token as the browser resolves it, so hex, rgb() and color-mix() themes all work.
    const probe = document.createElement('span');
    probe.style.display = 'none';
    document.body.appendChild(probe);
    const rgbOf = (token) => {
      probe.style.color = '';
      probe.style.color = `var(${token})`;
      const v = getComputedStyle(probe).color;
      const nums = (v.match(/-?[0-9.]+/g) || []).map(Number);
      if (nums.length < 3) return null;
      const unit = /^color\(/.test(v) ? 255 : 1;
      return nums.slice(0, 3).map(x => Math.max(0, Math.min(255, Math.round(x * unit))));
    };
    const colors = ['--brass', '--ok', '--info', '--bad', '--ink'].map(rgbOf).filter(Boolean);
    probe.remove();
    if (colors.length === 0) { setDone(true); return undefined; }
    // Paper: each flake has a lit face and a shaded back (the light is top-left), so it reads as
    // paper turning over, not as dots.
    const mix = (ch, to, f) => `rgb(${ch.map(v => Math.round(v + (to - v) * f)).join(',')})`;
    const paper = colors.map(c => ({ lit: mix(c, 255, 0.12), back: mix(c, 0, 0.38) }));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const c = canvas.getContext('2d');
    if (!c) { setDone(true); return undefined; }
    c.scale(dpr, dpr);
    const n = w < 500 ? 56 : 84;
    const speed = Math.max(9, Math.min(15, h / 55));
    const pieces = Array.from({ length: n }, (_, i) => {
      const left = i % 2 === 0;
      // Each cannon fires up and in towards the middle.
      const spread = 0.15 + Math.random() * 0.5;
      const v = speed * (0.7 + Math.random() * 0.5);
      return {
        x: left ? w * 0.06 : w * 0.94,
        y: h * 0.8,
        vx: Math.sin(spread) * v * (left ? 1 : -1),
        vy: -Math.cos(spread) * v,
        s: 5 + Math.random() * 5,
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.4,
        col: paper[i % paper.length],
        ph: Math.random() * Math.PI * 2,
        vf: 0.12 + Math.random() * 0.16
      };
    });
    let raf = 0;
    const start = performance.now();
    let last = start;
    const frame = (now) => {
      const dt = Math.min(2.5, (now - last) / 16.7);
      last = now;
      const life = (now - start) / duration;
      c.clearRect(0, 0, w, h);
      c.globalAlpha = life > 0.7 ? Math.max(0, (1 - life) / 0.3) : 1;
      for (const p of pieces) {
        p.vy += 0.32 * dt;
        p.vx *= 0.99;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.r += p.vr * dt;
        p.ph += p.vf * dt;
        const turn = Math.cos(p.ph);
        c.fillStyle = turn > 0 ? p.col.lit : p.col.back;
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.r);
        c.scale(1, Math.max(0.12, Math.abs(turn)));
        c.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        c.restore();
      }
      if (life < 1) raf = requestAnimationFrame(frame);
      else setDone(true);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [duration]);
  if (done) return null;
  return <canvas ref={ref} className="fx-confetti" aria-hidden="true" />;
}

// Quick reactions from the room bar without opening the chat. Sent through the room chat like the
// chat panel's reaction row, so everyone sees the burst.
export function EmoteButton({ sendChat, onError }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  useBackClosable(open, () => setOpen(false));
  if (!sendChat) return null;

  const send = (emoji) => {
    if (sending) return;
    setSending(true);
    setOpen(false);
    play('emote');
    sendChat({ kind: 'reaction', text: emoji, to: null }, (res) => {
      setSending(false);
      if (!res?.success) onError?.(res?.error ? tServer(res.error) : t('chat.sendFail'));
    });
  };

  return (
    <span className="fx-emote" ref={ref}>
      <button
        type="button"
        className="icon-btn fx-emote-btn"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t('chat.sendAReaction')}
        title={t('chat.sendAReaction')}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="M8 14s1.5 2 4 2 4-2 4-2" />
          <line x1="9" y1="9" x2="9.01" y2="9" />
          <line x1="15" y1="9" x2="15.01" y2="9" />
        </svg>
      </button>
      {open && (
        <span className="reaction-picker-menu fx-emote-menu" role="menu">
          {REACTIONS.map(r => (
            <button key={r.emoji} type="button" role="menuitem" onClick={() => send(r.emoji)} aria-label={t('chat.sendReaction', { label: reactionLabel(r.emoji) })} title={reactionLabel(r.emoji)} disabled={sending}>
              {r.emoji}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

// Reaction bursts shown just under each player's chip in the players strip. The strip scrolls
// sideways (and so clips), so the bursts live in a layer laid over it with the same columns.
// Without a strip (boards that draw their own players) they gather at the top centre.
export function ReactionLayer({ bursts, playerIds, stripRef }) {
  const [box, setBox] = useState(null);
  const any = Object.keys(bursts || {}).length > 0;
  useLayoutEffect(() => {
    if (!any) return;
    const el = stripRef?.current;
    setBox(el ? { top: el.offsetTop, height: el.offsetHeight, left: el.offsetLeft, width: el.offsetWidth } : null);
  }, [any, stripRef]);
  if (!any) return null;
  if (!box) {
    const all = Object.values(bursts).flat().slice(-3);
    return (
      <div className="fx-react-layer is-free">
        <span className="fx-react-cell"><ReactionBursts items={all} side="bottom" /></span>
      </div>
    );
  }
  return (
    <div className="fx-react-layer" style={{ top: box.top, height: box.height, left: box.left, width: box.width }}>
      {playerIds.map(id => (
        <span key={id} className="fx-react-cell"><ReactionBursts items={bursts[id]} side="bottom" /></span>
      ))}
    </div>
  );
}
