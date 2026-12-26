// Ranked play on the client: the server (server/ranked.js) sends tiers and placement progress,
// never a rating number. rank:me { deviceId, gameId? } and rank:board { deviceId, gameId }.
import { useEffect, useState } from 'react';
import { socketCall } from './socketCall';
import { getDeviceId } from '../utils/identity';

export const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond'];
const ROMAN = { 1: 'I', 2: 'II', 3: 'III' };

// "Gold II", "Diamond", or "Placement 2 of 5".
export function tierText(t, card) {
  if (!card) return '';
  if (!card.placed && card.tier === undefined) return t('rank.placement', { n: card.played || 0, total: card.need || 5 });
  const name = t(`rank.tier.${card.tier}`);
  return card.div ? `${name} ${ROMAN[card.div] || ''}` : name;
}

// The toast after a ranked game (server event rank:update).
export function updateText(t, up) {
  if (!up) return '';
  if (!up.rated) return t(`rank.unrated.${up.reason}`) === `rank.unrated.${up.reason}` ? t('rank.unrated.other') : t(`rank.unrated.${up.reason}`);
  const a = up.after;
  const b = up.before;
  if (!a) return '';
  if (!a.placed) return t('rank.afterPlacement', { n: a.played, total: a.need });
  if (!b?.placed) return t('rank.placedAs', { tier: tierText(t, a) });
  const order = (c) => TIERS.indexOf(c.tier) * 3 + (3 - (c.div || 1));
  if (order(a) > order(b)) return t('rank.promoted', { tier: tierText(t, a) });
  if (order(a) < order(b)) return t('rank.demoted', { tier: tierText(t, a) });
  return t('rank.progress', { tier: tierText(t, a), pct: a.pct });
}

export function seasonName(t, id) {
  const [year, s] = String(id || '').split('-S');
  return t('rank.seasonName', { n: s, year });
}

export function seasonText(t, season, lang) {
  if (!season?.id) return '';
  const [year, s] = String(season.id).split('-S');
  let ends = '';
  try {
    ends = new Date(season.endsAt - 1).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  } catch {}
  return t('rank.season', { n: s, year, ends });
}

// { loading, data } for rank:me. Refetches when the socket reconnects or `key` changes.
export function useRankMe(socket, connected, gameId = null, key = 0) {
  const [state, setState] = useState({ loading: true, data: null });
  useEffect(() => {
    if (!socket || !connected) return undefined;
    let alive = true;
    socketCall(socket, 'rank:me', { deviceId: getDeviceId(), gameId }).then((res) => {
      if (alive) setState({ loading: false, data: res?.success ? res : null });
    });
    return () => { alive = false; };
  }, [socket, connected, gameId, key]);
  return state;
}
