// Room chat constants, kept in step with the server's allow-list (server/index.js CHAT_REACTIONS).
// Emoji appear only in chat; everything else in the interface stays plain text.
import { tOr } from '../i18n/index.js';

export const CHAT_MAX_LENGTH = 140;

export const REACTIONS = [
  { emoji: '\u{1F44D}', label: 'Thumbs up' },
  { emoji: '\u{1F602}', label: 'Laughing' },
  { emoji: '\u{1F62E}', label: 'Surprised' },
  { emoji: '\u{1F525}', label: 'On fire' },
  { emoji: '\u{1F44F}', label: 'Applause' },
  { emoji: '\u{1F622}', label: 'Sad' }
];

export const PRESETS = [
  'Good luck',
  'Your turn',
  'One more line',
  'Rematch?',
  'Well played',
  'Be right back'
];

// Display names in the current language; the emoji itself is what is sent.
export function reactionLabel(emoji) {
  const r = REACTIONS.find(x => x.emoji === emoji);
  return r ? tOr(`reaction.${emoji.codePointAt(0).toString(16).toUpperCase()}`, r.label) : '';
}

// Preset phrases are sent as plain text, so a Hindi player sends the Hindi wording.
export function presetText(index) {
  return tOr(`preset.${index}`, PRESETS[index]);
}

// Cut text to a number of characters without splitting an emoji in half.
export function clampChars(text, max = CHAT_MAX_LENGTH) {
  const chars = Array.from(String(text || ''));
  return chars.length > max ? chars.slice(0, max).join('') : String(text || '');
}

export function charCount(text) {
  return Array.from(String(text || '')).length;
}
