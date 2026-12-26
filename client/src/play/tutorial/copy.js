// Player copy (en + hi). Kept here so the tutorial needs no change to the app's i18n files.
export const COPY = {
  open: { en: 'Watch how to play', hi: 'खेलना सीखें, वीडियो देखें' },
  title: { en: 'How to play {game}', hi: '{game} कैसे खेलें' },
  play: { en: 'Play', hi: 'चलाएँ' },
  pause: { en: 'Pause', hi: 'रोकें' },
  replay: { en: 'Watch again', hi: 'फिर से देखें' },
  prev: { en: 'Previous part', hi: 'पिछला हिस्सा' },
  next: { en: 'Next part', hi: 'अगला हिस्सा' },
  mute: { en: 'Turn voice off', hi: 'आवाज़ बंद करें' },
  unmute: { en: 'Turn voice on', hi: 'आवाज़ चालू करें' },
  speed: { en: 'Playback speed', hi: 'चलने की रफ़्तार' },
  close: { en: 'Close', hi: 'बंद करें' },
  seek: { en: 'Tutorial progress', hi: 'वीडियो कहाँ तक चला' },
  part: { en: 'Part {n} of {total}', hi: 'भाग {n} / {total}' },
  lang: { en: 'Tutorial language', hi: 'वीडियो की भाषा' },
  noVoice: { en: 'No voice for this language on this device. Captions only.', hi: 'इस डिवाइस पर इस भाषा की आवाज़ नहीं है। सिर्फ़ लिखा हुआ दिखेगा।' },
  loading: { en: 'Loading the tutorial', hi: 'वीडियो खुल रहा है' },
  failed: { en: 'The tutorial could not load. Check your connection and try again.', hi: 'वीडियो नहीं खुल पाया। इंटरनेट देखकर फिर कोशिश करें।' },
  retry: { en: 'Try again', hi: 'फिर कोशिश करें' },
  done: { en: 'That is the whole game. You are ready to play.', hi: 'बस, यही पूरा खेल है। अब आप खेलने के लिए तैयार हैं।' },
};

export function say(key, lang, vars) {
  const e = COPY[key];
  const s = (e && (e[lang] || e.en)) || key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}
