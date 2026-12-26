// Bubble Pop: names, rules, option labels and every player-visible string (en + hi).
import { SHELL, OPTIONS, ERRORS, withText } from '../arcade/metaShared.js';

const meta = {
  id: 'bubbles',
  shell: { ...SHELL },
  name: { en: 'Bubble Pop', hi: 'बबल पॉप' },
  tagline: { en: 'Aim, bounce and pop glass marbles', hi: 'निशाना लगाइए, टकराइए और काँच के कंचे फोड़िए' },
  accent: 'var(--info)',
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Glass marbles hang from a brass rail at the top. Shoot marbles up from the launcher at the bottom.',
      'Drag to aim and follow the dotted guide, then let go to shoot. Let go below the launcher to cancel. On a keyboard, the arrow keys aim, space or up shoots and X or down swaps.',
      'A shot bounces off the side walls and sticks where it first touches a marble or the rail.',
      'Join three or more marbles of one colour and they pop. Marbles that no longer hang from the rail fall and score extra. Popping on shot after shot builds a streak worth more.',
      'Tap the small marble next to the launcher to swap it with the loaded one. Loaded marbles are always a colour that is still on the board.',
      'Levels: every few shots the rail drops one row. Clear the board for a bonus and the next, harder level.',
      'Endless: a new row pushes everything down every few seconds, a little faster as you go.',
      'The game ends when a marble reaches the line near the bottom.',
      'Race: everyone plays the same layouts and marbles at the same time, and the highest score wins. Every game is checked on the server by replaying your shots. There is no real money anywhere.',
    ],
    hi: [
      'काँच के कंचे ऊपर पीतल की छड़ से लटके हैं। नीचे के लॉन्चर से कंचे ऊपर की ओर मारिए।',
      'निशाना लगाने के लिए खींचें और बिंदुओं वाली लाइन देखें, फिर छोड़कर शॉट मारें। लॉन्चर के नीचे छोड़ने पर शॉट रद्द हो जाता है। कीबोर्ड पर तीर से निशाना, स्पेस या ऊपर से शॉट, और X या नीचे से बदलें।',
      'शॉट दीवारों से टकराकर लौटता है और जहाँ पहले किसी कंचे या छड़ को छूता है, वहीं चिपक जाता है।',
      'एक रंग के तीन या ज़्यादा कंचे जोड़ें तो वे फूट जाते हैं। जो कंचे छड़ से नहीं टिके रहते, वे गिरते हैं और ज़्यादा अंक देते हैं। लगातार शॉट में फोड़ने से सिलसिला बनता है और अंक बढ़ते हैं।',
      'लॉन्चर के पास वाले छोटे कंचे पर टैप करके उसे लोड किए कंचे से बदलें। लोड होने वाला कंचा हमेशा उसी रंग का होता है जो बोर्ड पर बचा है।',
      'लेवल: हर कुछ शॉट के बाद छड़ एक पंक्ति नीचे आती है। बोर्ड साफ़ करने पर बोनस और अगला, थोड़ा कठिन लेवल मिलता है।',
      'अंतहीन: हर कुछ सेकंड एक नई पंक्ति सब को नीचे धकेलती है, और धीरे-धीरे तेज़ी से।',
      'कोई कंचा नीचे की रेखा तक पहुँचा तो खेल खत्म।',
      'रेस: सब एक साथ एक जैसे लेवल और कंचों से खेलते हैं, और सबसे ज़्यादा अंक जीतते हैं। हर खेल सर्वर पर आपके शॉट दोहराकर जाँचा जाता है। इसमें कहीं भी असली पैसा नहीं है।',
    ],
  },
  options: {
    ...OPTIONS,
    mode: {
      label: { en: 'Mode', hi: 'मोड' },
      values: {
        levels: { en: 'Levels', hi: 'लेवल' },
        endless: { en: 'Endless', hi: 'अंतहीन' },
      },
    },
  },
  errors: ERRORS,
  text: withText(
    {
      level: 'Level',
      dropIn: 'Rail drops in',
      popped: 'Popped',
      nextRow: 'New row in',
      endLine: 'The marbles reached the line',
      hint: 'Drag to aim, let go to shoot',
    },
    {
      level: 'लेवल',
      dropIn: 'छड़ खिसकेगी',
      popped: 'फोड़े',
      nextRow: 'नई पंक्ति',
      endLine: 'कंचे रेखा तक पहुँच गए',
      hint: 'निशाने के लिए खींचें, शॉट के लिए छोड़ें',
    },
  ),
};

export default meta;
