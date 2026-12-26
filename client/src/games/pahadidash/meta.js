// Pahadi Dash: names, rules, option labels and every player-visible string (en + hi).
import { SHELL, OPTIONS, ERRORS, withHit } from '../runner/metaShared.js';

const meta = {
  id: 'pahadidash',
  // The board shows the runners, the clock and the race itself; the room shell leaves them out.
  shell: { ...SHELL, immersive: true },
  name: { en: 'Pahadi Dash', hi: 'पहाड़ी डैश' },
  tagline: { en: 'Race down a winding mountain trail', hi: 'घुमावदार पहाड़ी रास्ते पर दौड़ें' },
  accent: 'var(--ok)',
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Run down a mountain trail through the pines for as long as you can. The trail gets faster the farther you go.',
      'Swipe left or right, or use the arrow keys, to move across the three lines of the trail.',
      'At a bend a wooden rail closes the trail and a sign points the way. Swipe that way inside the bend to turn, or you run off the trail.',
      'Swipe up to jump over roots and cracks. Swipe down to slide under low branches and flag lines. Rockfalls and boulders have to be passed on another line; log piles can also be jumped. Clipping the side of something while changing lane only bounces you back and slows you for a moment; running into it head-on ends the run. On rope bridges keep to the planks in the middle.',
      'Pick up coins on the way. An apricot is worth 5 coins. A magnet pulls in coins from every line, the 2x token doubles coins for a while, and a shield takes one knock for you.',
      'Coins fill the pony meter. When it glows, double tap (or press Enter) to ride a mountain pony for about 8 seconds: faster, and one knock only throws you off. On rope bridges keep to the planks.',
      'Power-ups: the cloth wing lifts you over everything for a few seconds with coins in the air, spring chappals make jumps high enough to clear rocks and logs, the magnet switches on as you pick it up and pulls in coins from every lane, 2x doubles coins and the shield takes one knock.',
      'Solo: run as far as you can, finish daily tasks, find today\'s word letter by letter, and spend coins on upgrades and new looks. You can revive once per run with a token you earned. Today\'s track is the same trail for everyone all day. Races use the same power-ups for everyone, with no upgrades or revives, and there is no real money anywhere.',
      'Race: everyone runs the same trail at the same time and sees the others as shadows. The longest run wins; coins break a tie. Every run is checked on the server by replaying your moves. Leaving keeps the distance you have run.',
    ],
    hi: [
      'चीड़ के जंगल से होकर जाते पहाड़ी रास्ते पर जितनी देर हो सके दौड़िए। जितना आगे जाएँगे, रफ़्तार उतनी बढ़ेगी।',
      'रास्ते की तीन लाइनों के बीच जाने के लिए बाएँ या दाएँ स्वाइप करें, या एरो कीज़ दबाएँ।',
      'मोड़ पर लकड़ी की रेलिंग रास्ता बंद करती है और तख्ती दिशा बताती है। मोड़ के अंदर उसी तरफ़ स्वाइप करके मुड़ें, नहीं तो आप रास्ते से बाहर चले जाएँगे।',
      'जड़ों और दरारों के ऊपर से कूदने के लिए ऊपर स्वाइप करें। नीची डालियों और झंडियों के नीचे से फिसलने के लिए नीचे स्वाइप करें। गिरे पत्थर और बड़ी चट्टान से बचने के लिए लाइन बदलें; लकड़ी के ढेर के ऊपर से कूद भी सकते हैं। लेन बदलते समय किसी चीज़ के किनारे से टकराने पर आप बस वापस अपनी लेन में आ जाते हैं और पल भर धीमे होते हैं; सीधे सामने से टकराने पर दौड़ ख़त्म। रस्सी के पुल पर बीच के तख्तों पर ही रहें।',
      'रास्ते में सिक्के उठाइए। खुबानी 5 सिक्कों के बराबर है। चुंबक हर लाइन से सिक्के खींच लेता है, 2x कुछ देर के लिए सिक्के दोगुने करता है, और कवच एक टक्कर झेल लेता है।',
      'सिक्कों से टट्टू मीटर भरता है। जब वह चमके, दो बार टैप करें (या एंटर दबाएँ) और लगभग 8 सेकंड पहाड़ी टट्टू की सवारी करें: रफ़्तार बढ़ती है और टक्कर लगने पर बस सवारी छूटती है। रस्सी के पुल पर तख़्तों पर रहें।',
      'पावर-अप: कपड़े के पंख कुछ सेकंड सब के ऊपर उड़ाते हैं और हवा में सिक्के मिलते हैं, स्प्रिंग चप्पल से इतनी ऊँची छलांग कि पत्थर और लकड़ी भी पार हो जाएँ, चुंबक उठाते ही चालू होकर हर लेन के सिक्के खींचता है, 2x सिक्के दोगुने करता है और कवच एक टक्कर झेल लेता है।',
      'अकेले: जितना दूर हो सके दौड़िए, रोज़ के काम पूरे कीजिए, आज का शब्द अक्षर-अक्षर ढूँढिए, और सिक्कों से अपग्रेड और नए रूप लीजिए। कमाए हुए टोकन से हर दौड़ में एक बार फिर उठ सकते हैं। आज का रास्ता पूरे दिन सबके लिए एक जैसा रहता है। रेस में सबके पावर-अप एक जैसे, न अपग्रेड न दोबारा उठना, और कहीं भी असली पैसा नहीं है।',
      'रेस: सब एक ही रास्ते पर एक साथ दौड़ते हैं और बाकी खिलाड़ी परछाईं की तरह दिखते हैं। सबसे लंबी दौड़ जीतती है, बराबरी पर सिक्के देखे जाते हैं। हर दौड़ सर्वर पर आपकी चालें दोहराकर जाँची जाती है। बीच में छोड़ने पर आपकी दौड़ी दूरी बनी रहती है।',
    ],
  },
  options: OPTIONS,
  errors: ERRORS,
  text: withHit(
    { rockfall: 'You ran into fallen rocks', boulder: 'You ran into a boulder', logs: 'You ran into a log pile', root: 'You tripped on a root', gap: 'You fell into a crack', branch: 'You ran into a branch', flags: 'You ran into a flag line', drop: 'You stepped off the bridge' },
    { rockfall: 'आप गिरे पत्थरों से टकरा गए', boulder: 'आप चट्टान से टकरा गए', logs: 'आप लकड़ी के ढेर से टकरा गए', root: 'आप जड़ से टकराकर गिर गए', gap: 'आप दरार में गिर गए', branch: 'आप डाली से टकरा गए', flags: 'आप झंडियों से टकरा गए', drop: 'आप पुल से नीचे गिर गए' },
    {
      en: {
        names: { rockfall: 'Fallen rocks', boulder: 'Boulder', logs: 'Log pile', root: 'Tree root', gap: 'Crack', branch: 'Low branch', flags: 'Prayer-flag line', drop: 'Open bridge side' },
        howTo: { rockfall: 'change lane', boulder: 'change lane', logs: 'jump or change lane', root: 'jump over', gap: 'jump over', branch: 'slide under', flags: 'slide under', drop: 'stay on the planks' },
        ride: 'Pony', kite: 'Cloth wing', endTurn: 'Swipe towards the bend before it',
        themes: { day: 'Day', dusk: 'Dusk', snow: 'Snow', monsoon: 'Monsoon', diwali: 'Diwali', holi: 'Holi', pongal: 'Pongal' },
      },
      hi: {
        names: { rockfall: 'गिरे पत्थर', boulder: 'चट्टान', logs: 'लकड़ी का ढेर', root: 'पेड़ की जड़', gap: 'दरार', branch: 'नीची डाली', flags: 'झंडियों की डोरी', drop: 'पुल का खुला किनारा' },
        howTo: { rockfall: 'लेन बदलें', boulder: 'लेन बदलें', logs: 'कूदें या लेन बदलें', root: 'ऊपर से कूदें', gap: 'ऊपर से कूदें', branch: 'नीचे से फिसलें', flags: 'नीचे से फिसलें', drop: 'तख़्तों पर रहें' },
        ride: 'टट्टू', kite: 'कपड़े के पंख', endTurn: 'मोड़ से पहले उसकी ओर स्वाइप करें',
        themes: { day: 'दिन', dusk: 'शाम', snow: 'बर्फ़', monsoon: 'बरसात', diwali: 'दिवाली', holi: 'होली', pongal: 'पोंगल' },
      },
    },
  ),
};

export default meta;
