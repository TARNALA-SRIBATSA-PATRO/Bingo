// Would You Rather: names, rules, option labels and every player-visible string (en + hi).
export default {
  id: 'wouldyourather',
  shell: { players: false, turnLine: false, timer: false },
  name: { en: 'Would You Rather', hi: 'क्या पसंद करोगे' },
  tagline: {
    en: 'Everyone votes in secret, then guess what the room picked.',
    hi: 'सब गुप्त वोट दें, फिर भाँपिए कि ज़्यादातर ने क्या चुना।',
  },
  accent: 'var(--info)',
  players: { min: 2, max: 8 },
  rules: {
    en: [
      '2 to 8 players. Each round shows two choices.',
      'Pick the one you like, then guess which one most players will pick.',
      'Votes stay hidden until everyone has voted or time runs out.',
      'A right guess of the majority is one point. A tie scores nothing.',
      'Most points after the last round wins.',
    ],
    hi: [
      '2 से 8 खिलाड़ी। हर दौर में दो विकल्प आते हैं।',
      'पहले अपनी पसंद चुनिए, फिर अंदाज़ा लगाइए कि ज़्यादातर लोग क्या चुनेंगे।',
      'सबके वोट देने या समय खत्म होने तक वोट छिपे रहते हैं।',
      'बहुमत का सही अंदाज़ा एक अंक देता है। बराबरी पर किसी को अंक नहीं।',
      'आखिरी दौर के बाद सबसे ज़्यादा अंक वाला जीतता है।',
    ],
  },
  options: {
    rounds: { label: { en: 'Rounds', hi: 'दौर' }, values: { 5: { en: '5', hi: '5' }, 8: { en: '8', hi: '8' }, 12: { en: '12', hi: '12' } } },
    familySafe: { label: { en: 'Family safe', hi: 'परिवार के लिए' }, values: { true: { en: 'On', hi: 'चालू' }, false: { en: 'Off', hi: 'बंद' } } },
    lang: { label: { en: 'Language', hi: 'भाषा' }, values: { en: { en: 'English', hi: 'अंग्रेज़ी' }, hi: { en: 'Hindi', hi: 'हिंदी' } } },
  },
  errors: {
    'already-voted': { en: 'Your vote is in.', hi: 'आपका वोट पड़ चुका है।' },
    'wrong-phase': { en: 'Not right now.', hi: 'अभी नहीं।' },
  },
  text: {
    roundNo: { en: 'Round {n} of {total}', hi: 'दौर {n} / {total}' },
    rather: { en: 'Would you rather', hi: 'आप क्या पसंद करेंगे' },
    step1: { en: 'Which would you pick?', hi: 'आप क्या चुनेंगे?' },
    step2: { en: 'Which will most players pick?', hi: 'ज़्यादातर लोग क्या चुनेंगे?' },
    waiting: { en: 'Vote sealed. Waiting for the others.', hi: 'वोट बंद हो गया। बाकी का इंतज़ार।' },
    back: { en: 'Change my pick', hi: 'पसंद बदलें' },
    yourPick: { en: 'Your pick', hi: 'आपकी पसंद' },
    result: { en: 'Most picked: {choice}', hi: 'ज़्यादातर की पसंद: {choice}' },
    even: { en: 'The room is split evenly.', hi: 'राय आधी-आधी रही।' },
    voted: { en: '{n} of {total} voted', hi: '{total} में से {n} वोट' },
    won: { en: '{name} read the room best.', hi: '{name} ने सबका मन सबसे अच्छा भाँपा।' },
    tie: { en: 'A tie at the top.', hi: 'पहले स्थान पर बराबरी।' },
  },
};
