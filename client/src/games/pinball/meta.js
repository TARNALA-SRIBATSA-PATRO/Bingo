// Pinball: names, rules, option labels and every player-visible string (en + hi).
import { SHELL, OPTIONS, ERRORS, withText } from '../arcade/metaShared.js';

const meta = {
  id: 'pinball',
  shell: { ...SHELL },
  name: { en: 'Pinball', hi: 'पिनबॉल' },
  tagline: { en: 'A monsoon carnival table with kites, umbrellas and a giant wheel', hi: 'पतंग, छाते और बड़े झूले वाली बरसाती मेले की टेबल' },
  accent: 'var(--info)',
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Keep the ball on the table with the two flippers and score as many points as you can. You have three balls.',
      'Touch and hold the left or right half of the screen to raise that flipper. Both thumbs work at once. On a keyboard use Z or Left Shift or the Left arrow, and M or Right Shift or the Right arrow.',
      'To launch, pull the plunger down and let go, or tap it for a good launch. On a keyboard hold Space or the Down arrow to pull and let go to launch.',
      'The umbrella bumpers and the slingshots kick the ball around. Roll through all three rain lamps at the top to raise the bonus multiplier, up to 5x. A flipper press moves the lit lamps.',
      'Knock down all three kite targets to light the lock, then send the ball into the kite saucer to lock it. Lock two balls to start a three ball multiball, where every shot up the giant wheel ramp is a jackpot.',
      'For a few seconds after a new ball is launched, a ball that drains is given back.',
      'Press N or T to nudge the table. Nudge too often in a short time and the table tilts: the flippers stop and that ball is lost.',
      'Race: everyone plays the same table at the same time and the most points wins. Every game is checked on the server by replaying your moves. There is no real money anywhere.',
    ],
    hi: [
      'दोनों फ़्लिपर से गेंद को टेबल पर बनाए रखें और जितने हो सकें उतने अंक बनाएँ। आपके पास तीन गेंदें हैं।',
      'स्क्रीन के बाएँ या दाएँ आधे हिस्से को छूकर दबाए रखें, उस तरफ़ का फ़्लिपर उठ जाएगा। दोनों अंगूठे एक साथ चलते हैं। कीबोर्ड पर Z या बायाँ Shift या बायाँ एरो, और M या दायाँ Shift या दायाँ एरो दबाएँ।',
      'गेंद छोड़ने के लिए प्लंजर को नीचे खींचकर छोड़ें, या अच्छे शॉट के लिए उसे टैप करें। कीबोर्ड पर Space या नीचे वाला एरो दबाए रखें और छोड़ दें।',
      'छाते वाले बंपर और स्लिंगशॉट गेंद को उछालते हैं। ऊपर के तीनों बारिश वाले लैंप से गुज़रें तो बोनस गुणक 5 गुना तक बढ़ता है। फ़्लिपर दबाने से जले हुए लैंप खिसकते हैं।',
      'तीनों पतंग वाले निशाने गिराएँ तो लॉक जलता है, फिर गेंद को पतंग वाली कटोरी में भेजकर लॉक करें। दो गेंदें लॉक होने पर तीन गेंदों का मल्टीबॉल शुरू होता है, जिसमें बड़े झूले वाली ढलान का हर शॉट जैकपॉट है।',
      'नई गेंद छोड़ने के बाद कुछ सेकंड तक गेंद नीचे गिर जाए तो वापस मिल जाती है।',
      'टेबल को धक्का देने के लिए N या T दबाएँ। थोड़े समय में बहुत बार धक्का दिया तो टेबल टिल्ट हो जाती है: फ़्लिपर रुक जाते हैं और वह गेंद चली जाती है।',
      'रेस: सब एक ही टेबल एक साथ खेलते हैं और सबसे ज़्यादा अंक वाला जीतता है। हर खेल सर्वर पर आपकी चालें दोहराकर जाँचा जाता है। इसमें कहीं भी असली पैसा नहीं है।',
    ],
  },
  options: { ...OPTIONS },
  errors: ERRORS,
  text: withText(
    {
      board: 'Pinball table',
      ball: 'Ball',
      bonus: 'Bonus',
      locks: 'Locks',
      multiball: 'Multiball',
      tilt: 'Tilt',
      save: 'Ball save',
      endDrain: 'Out of balls',
      hint: 'Hold each side for the flippers. Pull the plunger or press Space to launch.',
    },
    {
      board: 'पिनबॉल टेबल',
      ball: 'गेंद',
      bonus: 'बोनस',
      locks: 'लॉक',
      multiball: 'मल्टीबॉल',
      tilt: 'टिल्ट',
      save: 'गेंद सुरक्षित',
      endDrain: 'गेंदें खत्म',
      hint: 'फ़्लिपर के लिए दोनों तरफ़ दबाए रखें। गेंद छोड़ने के लिए प्लंजर खींचें या Space दबाएँ।',
    },
  ),
};

export default meta;
