// Badminton: names, rules, option labels, error copy and board text (en + hi).
import { ERRORS, TEXT } from '../racquet/text.js';

const meta = {
  id: 'badminton',
  // The board shows players, scores and whose stroke it is; it runs full screen.
  shell: { players: false, turnLine: false, timer: false, immersive: true, portrait: true },
  name: { en: 'Badminton', hi: 'बैडमिंटन' },
  tagline: { en: 'Clear, drop and smash. Time the swipe, place the shuttle.', hi: 'क्लियर, ड्रॉप और स्मैश। सही समय पर स्वाइप, सही जगह शटल।' },
  accent: 'var(--ok)',
  players: { min: 2, max: 2 },
  rules: {
    en: [
      'Two players rally a shuttle over the net. Every rally wins a point for someone (rally scoring).',
      'A ring shows where the shuttle will reach you. Swipe up as it closes: perfect timing puts the shuttle where you aim, early sends it long, late sends it short or into the net.',
      'Swipe left or right to aim. A slow swipe plays a high clear to the back, a quicker one a flat drive, a fast swipe at a high shuttle is a smash. Tap for a drop, or a net shot when the shuttle is short.',
      'Shots placed far from your opponent give them less time. Lines are in; a shuttle going out can be left alone and wins you the point.',
      'The rally winner serves. Even score serves from the right court, odd from the left, always diagonally. Tap for a short serve, swipe for a high one.',
      'A game is to 21 (or 15, 11), win by 2, and at 29 all the next point wins. Play one game or best of three.',
    ],
    hi: [
      'दो खिलाड़ी नेट के ऊपर से शटल का आदान-प्रदान करते हैं। हर रैली किसी न किसी को एक अंक देती है।',
      'एक घेरा दिखाता है कि शटल आप तक कहाँ पहुँचेगी। घेरा छोटा होते ही ऊपर स्वाइप करें: सही समय पर शटल निशाने पर जाती है, जल्दी पर लंबी, देर से पर छोटी या नेट में।',
      'बाएँ या दाएँ स्वाइप से निशाना लगाएँ। धीमा स्वाइप पीछे तक ऊँचा क्लियर, थोड़ा तेज़ सीधी ड्राइव, ऊँची शटल पर तेज़ स्वाइप स्मैश। ड्रॉप के लिए टैप करें, शटल पास हो तो नेट शॉट।',
      'सामने वाले से दूर रखा शॉट उसे कम समय देता है। लाइन पर गिरी शटल अंदर है; बाहर जाती शटल छोड़ दें तो अंक आपका।',
      'रैली जीतने वाला सर्विस करता है। सम अंक पर दाएँ कोर्ट से, विषम पर बाएँ से, हमेशा तिरछी। छोटी सर्विस के लिए टैप, ऊँची के लिए स्वाइप।',
      'गेम 21 (या 15, 11) अंकों का, 2 अंकों की बढ़त ज़रूरी, और 29-29 पर अगला अंक जीतता है। एक गेम या तीन में से दो।',
    ],
  },
  options: {
    points: {
      label: { en: 'Points per game', hi: 'हर गेम के अंक' },
      values: { 21: { en: '21 points', hi: '21 अंक' }, 15: { en: '15 points', hi: '15 अंक' }, 11: { en: '11 points', hi: '11 अंक' } },
    },
    games: {
      label: { en: 'Match', hi: 'मैच' },
      values: { 1: { en: 'One game', hi: 'एक गेम' }, 3: { en: 'Best of 3', hi: 'तीन में से दो' } },
    },
  },
  errors: ERRORS,
  text: {
    en: { ...TEXT.en, incoming: 'Swipe as the shuttle reaches the ring', serve: 'Your serve. Tap for a short serve, swipe up for a high one.' },
    hi: { ...TEXT.hi, incoming: 'शटल घेरे तक पहुँचे तब स्वाइप करें', serve: 'आपकी सर्विस। छोटी सर्विस के लिए टैप करें, ऊँची के लिए ऊपर स्वाइप करें।' },
  },
};

export default meta;
