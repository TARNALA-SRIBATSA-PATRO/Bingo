// Hand behaviour shared by the card boards: drag a card up to the table to play it (tapping still
// works), and the line that says why a card cannot be played.
import { useEffect, useRef } from 'react';

const START = 8; // px before a press becomes a drag
const THROW = 56; // px upward that counts as playing the card

const buzz = () => { try { navigator.vibrate?.(12); } catch { /* not supported */ } };

// Spread the result on the hand element and give each card button data-card={id}.
// onDrop(card) plays it and returns true, or returns false to send the card back.
export function useDragPlay(onDrop) {
  const d = useRef(null);
  const swallow = useRef(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const back = (el) => {
    el.style.transition = 'translate 180ms ease-out';
    el.style.translate = '0px 0px';
    el.classList.remove('is-drag');
  };
  return {
    onPointerDown(e) {
      const el = e.target.closest?.('[data-card]');
      if (!el || el.disabled || (e.button !== undefined && e.button !== 0)) return;
      d.current = { el, card: el.dataset.card, x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    },
    onPointerMove(e) {
      const s = d.current;
      if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!s.on) {
        if (dx * dx + dy * dy < START * START) return;
        s.on = true;
        s.z = s.el.style.zIndex;
        // The deal animation holds `translate`; it has finished by the time a card can be dragged.
        s.el.style.animation = 'none';
        s.el.style.transition = 'none';
        s.el.style.zIndex = '60';
        s.el.classList.add('is-drag');
      }
      s.el.style.translate = `${dx}px ${dy}px`;
    },
    onPointerUp(e) {
      const s = d.current;
      if (!s || s.id !== e.pointerId) return;
      d.current = null;
      if (!s.on) return;
      swallow.current = true;
      setTimeout(() => { swallow.current = false; }, 0);
      s.el.style.zIndex = s.z;
      if (e.clientY - s.y < -THROW && onDrop(s.card)) {
        buzz();
        s.el.classList.remove('is-drag');
        // It leaves the hand with the next view; if the move is refused it comes home.
        timer.current = setTimeout(() => back(s.el), 900);
        return;
      }
      back(s.el);
    },
    onPointerCancel() {
      const s = d.current;
      d.current = null;
      if (s?.on) { s.el.style.zIndex = s.z; back(s.el); }
    },
    onClickCapture(e) {
      if (swallow.current) { e.stopPropagation(); e.preventDefault(); }
    },
  };
}

const WHY = {
  follow: { en: 'Follow the suit that was led.', hi: 'जो रंग चला है वही खेलें।' },
  lead: { en: 'That suit cannot be led yet.', hi: 'इस रंग से अभी शुरुआत नहीं हो सकती।' },
  no: { en: 'That card cannot be played now.', hi: 'यह पत्ता अभी नहीं चल सकता।' },
};

export function whyNot(card, hand, trick, lang) {
  const suit = card.slice(-1);
  let key = 'no';
  if (!trick?.length) key = suit === 'H' || suit === 'S' ? 'lead' : 'no';
  else {
    const led = trick[0].c.slice(-1);
    if (suit !== led && hand.some((c) => c.slice(-1) === led)) key = 'follow';
  }
  return WHY[key][lang] || WHY[key].en;
}

export const LEAD = { en: 'Lead', hi: 'पहल' };
