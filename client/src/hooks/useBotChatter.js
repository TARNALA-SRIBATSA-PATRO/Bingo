import { useEffect, useRef } from 'react';
import { REACTIONS } from '../utils/chat';
import { BOT_ID } from '../utils/opponent';

// The quick-match opponent (a computer player under a person's name) now and then reacts the way
// people do in a room: a greeting at the start, a reaction when it finishes a line, "Well played"
// when the round ends, and the odd answer to the player's own messages. It stays light: a few
// messages a round at most, never two close together.
const EMOJI = Object.fromEntries(REACTIONS.map(r => [r.label, r.emoji]));
const MAX_PER_ROUND = 5;
const MIN_GAP_MS = 6000;

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export default function useBotChatter({ roomData, gameOver, playerId, chatMessages, addMessage }) {
  const state = useRef({ round: null });
  const timers = useRef(new Set());

  const active = Boolean(roomData?.isBot && roomData?.disguised);
  const bot = active ? (roomData.players || []).find(p => p.id === BOT_ID) : null;
  const me = active ? (roomData.players || []).find(p => p.id === playerId) : null;
  const roundKey = active ? `${roomData.id}:${roomData.currentGameIndex}` : null;
  const status = roomData?.status;
  const botLines = bot ? new Set(bot.bingoLines || []).size : 0;
  const myLines = me ? new Set(me.bingoLines || []).size : 0;

  // Say something after a short, human pause, within the per-round limits.
  const say = (kind, text, { delay = 900 + Math.random() * 1600, force = false } = {}) => {
    const s = state.current;
    const now = Date.now();
    if (!force && (s.count >= MAX_PER_ROUND || now - s.lastAt < MIN_GAP_MS)) return;
    s.count += 1;
    s.lastAt = now + delay;
    const round = s.round;
    const t = setTimeout(() => {
      timers.current.delete(t);
      if (state.current.round !== round || !bot) return;
      addMessage({
        id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        roomId: roomData.id,
        fromId: BOT_ID,
        fromName: bot.name,
        kind,
        text,
        to: null,
        toName: null,
        at: Date.now()
      });
    }, delay);
    timers.current.add(t);
  };

  // A new round (or leaving the game) starts the counters again and drops anything pending.
  useEffect(() => {
    if (state.current.round === roundKey) return;
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    state.current = {
      round: roundKey, count: 0, lastAt: 0, greeted: false, ended: false,
      botLines: 0, myLines: 0, seen: null
    };
  }, [roundKey]);

  // Greeting when play starts.
  useEffect(() => {
    if (!active || status !== 'playing') return;
    const s = state.current;
    if (s.greeted) return;
    s.greeted = true;
    if (Math.random() < 0.45) say('text', pick(['Good luck', 'Good luck', 'Hi']), { delay: 1200 + Math.random() * 1800 });
  }, [active, status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lines finished during the round.
  useEffect(() => {
    if (!active || status !== 'playing') return;
    const s = state.current;
    if (botLines > s.botLines && botLines < 5 && Math.random() < 0.35) {
      say('reaction', pick([EMOJI['On fire'], EMOJI['Thumbs up'], EMOJI['Laughing']]));
    } else if (myLines > s.myLines && myLines >= 3 && myLines < 5 && Math.random() < 0.2) {
      say('reaction', EMOJI.Surprised);
    }
    s.botLines = botLines;
    s.myLines = myLines;
  }, [active, status, botLines, myLines]); // eslint-disable-line react-hooks/exhaustive-deps

  // End of the round.
  useEffect(() => {
    if (!active || !gameOver) return;
    const s = state.current;
    if (s.ended) return;
    s.ended = true;
    const winners = gameOver.winners || [];
    const iWon = winners.some(w => w.id === playerId);
    const botWon = winners.some(w => w.id === BOT_ID);
    if (gameOver.draw || (iWon && botWon)) {
      if (Math.random() < 0.6) say('reaction', EMOJI.Surprised, { force: true });
    } else if (iWon) {
      if (Math.random() < 0.8) say('text', 'Well played', { force: true });
      else say('reaction', EMOJI.Applause, { force: true });
    } else if (botWon && Math.random() < 0.5) {
      say('text', pick(['Good game', 'Well played', 'Rematch?']), { force: true });
    }
  }, [active, gameOver]); // eslint-disable-line react-hooks/exhaustive-deps

  // Now and then answer what the player sends.
  useEffect(() => {
    if (!active) return;
    const s = state.current;
    const last = chatMessages[chatMessages.length - 1];
    if (!last || last.id === s.seen) return;
    s.seen = last.id;
    if (last.fromId !== playerId) return;
    const text = String(last.text || '').toLowerCase();
    if (last.kind === 'text' && /good luck|gl\b|hi\b|hello|hey/.test(text) && Math.random() < 0.6) {
      say('text', /good luck|gl\b/.test(text) ? 'You too' : 'Hi', { force: true });
    } else if (last.kind === 'text' && /rematch/.test(text) && Math.random() < 0.6) {
      say('reaction', EMOJI['Thumbs up'], { force: true });
    } else if (last.kind === 'text' && /well played|good game|gg\b/.test(text) && Math.random() < 0.6) {
      say('text', 'Thanks', { force: true });
    } else if (last.kind === 'reaction' && Math.random() < 0.25) {
      say('reaction', pick([EMOJI.Laughing, EMOJI['Thumbs up'], last.text]));
    }
  }, [active, chatMessages]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const set = timers.current;
    return () => set.forEach(clearTimeout);
  }, []);
}
