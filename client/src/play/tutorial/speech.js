// Voice-over for tutorials through the browser's own speech (Web Speech API, speechSynthesis).
// Nothing is downloaded. If the device has no voice for the language, speak() returns null and the
// player carries on with captions only; it never waits for speech that cannot happen.

const synth = () => (typeof window !== 'undefined' && window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function' ? window.speechSynthesis : null);

export const speechSupported = () => Boolean(synth());

let voices = [];
let listening = false;
function loadVoices() {
  const s = synth();
  if (!s) return [];
  try { voices = s.getVoices() || []; } catch { voices = []; }
  if (!listening) {
    listening = true;
    try { s.addEventListener('voiceschanged', () => { try { voices = s.getVoices() || []; } catch {} }); } catch {}
  }
  return voices;
}

// Best voice for 'en' or 'hi': Indian English first for English, then any English; Hindi only
// for Hindi (an English voice reading Devanagari is worse than captions alone).
export function pickVoice(lang) {
  const list = voices.length ? voices : loadVoices();
  const norm = (v) => String(v.lang || '').replace('_', '-').toLowerCase();
  if (lang === 'hi') {
    return list.find((v) => norm(v) === 'hi-in' && v.localService) || list.find((v) => norm(v) === 'hi-in') || list.find((v) => norm(v).startsWith('hi')) || null;
  }
  const order = ['en-in', 'en-gb', 'en-us'];
  for (const code of order) {
    const v = list.find((x) => norm(x) === code && x.localService) || list.find((x) => norm(x) === code);
    if (v) return v;
  }
  return list.find((v) => norm(v).startsWith('en')) || null;
}

// Starts saying `text`; returns { done: Promise<void>, cancel() } or null when there is no voice.
// `done` settles when speech ends, errors or is cancelled, so callers can always await it.
export function speak(text, lang, { rate = 1 } = {}) {
  const s = synth();
  if (!s || !text) return null;
  const voice = pickVoice(lang);
  // No voices reported yet (some browsers load them late): try with just the language tag for
  // English; Hindi needs a real Hindi voice.
  if (!voice && (lang === 'hi' || voices.length)) return null;
  try { s.cancel(); } catch {}
  let u;
  try {
    u = new window.SpeechSynthesisUtterance(text);
    u.lang = voice ? voice.lang : 'en-IN';
    u.rate = Math.min(2, Math.max(0.5, rate));
    u.pitch = 1;
  } catch { return null; }
  // Some engines reject a voice object they did not create; the lang tag alone still works.
  if (voice) try { u.voice = voice; } catch { /* keep lang only */ }
  let finish;
  const done = new Promise((res) => { finish = res; });
  let settled = false;
  const end = () => { if (!settled) { settled = true; finish(); } };
  u.onend = end;
  u.onerror = end;
  // Chrome sometimes never fires onend; a generous cap keeps the player moving.
  const cap = setTimeout(end, 1500 + (text.length * 110) / u.rate);
  done.then(() => clearTimeout(cap));
  try { s.speak(u); } catch { end(); return null; }
  return { done, cancel: () => { try { s.cancel(); } catch {} end(); } };
}

export function stopSpeech() {
  const s = synth();
  if (s) try { s.cancel(); } catch {}
}

// Warm the voice list early (voices load asynchronously in Chrome).
export function primeVoices() { loadVoices(); }
