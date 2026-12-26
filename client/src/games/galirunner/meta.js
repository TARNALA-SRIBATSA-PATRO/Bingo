// Gali Runner: names, rules, option labels and every player-visible string (en + hi).
import { SHELL, OPTIONS, ERRORS, withHit } from '../runner/metaShared.js';

const meta = {
  id: 'galirunner',
  // The board shows the runners, the clock and the race itself; the room shell leaves them out.
  shell: { ...SHELL, immersive: true },
  name: { en: 'Gali Runner', hi: 'गली रनर' },
  tagline: { en: 'Run through a lively Indian village', hi: 'रौनक भरे भारतीय गाँव में दौड़ें' },
  accent: 'var(--brass)',
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Run along a village road past ponds, fields, the haat and the railway line for as long as you can. The road gets faster the farther you go.',
      'Swipe left or right, or use the arrow keys, to change between the three lanes.',
      'Swipe up to jump over hay bales. Swipe down to slide under ropes and washing lines. Resting cows and parked cycles can be jumped or passed in another lane; handcarts only in another lane. Clipping the side of something while changing lane only bounces you back and slows you for a moment; running into it head-on ends the run.',
      'Mud puddles make you slip for a moment: you cannot steer and you slow down, and hitting something while slipping ends the run. Jump over them, or splash through on a cycle or with a shield.',
      'Coins fill the cycle meter. When it glows, double tap (or press Enter) to ride for about 8 seconds: you go faster, and one knock only throws you off the cycle.',
      'Power-ups: the kite lifts you over everything for a few seconds and leaves coins in the air, spring chappals make jumps high enough to clear carts, the magnet switches on as you pick it up and pulls in coins from every lane, 2x doubles coins and the shield takes one knock.',
      'The bagwaan saw you pluck his mango: he chases you with his lathi and his dog. He hangs back, but after a stumble or a slip he comes close for a few seconds, and a second stumble then means he catches you. Diamonds are rare on the road: pick one up in your lane.',
      'Solo: run as far as you can, finish daily tasks, find today\'s word letter by letter, and spend coins on upgrades and new looks. You can revive once per run with a token you earned, and Save me with diamonds after a crash: 1, then 2, then 4 in the same run. Today\'s track is the same road for everyone all day.',
      'Race: everyone runs the same road at the same time and sees the others as shadows. Everyone has the same power-ups, no upgrades, no revives and no Save me. The longest run wins; coins break a tie.',
      'Every run is checked on the server by replaying your moves, so only real runs count. Leaving keeps the distance you have run. There is no real money anywhere.',
    ],
    hi: [
      'गाँव की सड़क पर तालाब, खेत, हाट और रेल पटरी के पास से जितनी देर हो सके दौड़ते रहिए। जितना आगे जाएँगे, रफ़्तार उतनी बढ़ेगी।',
      'तीन लेन के बीच जाने के लिए बाएँ या दाएँ स्वाइप करें, या एरो कीज़ दबाएँ।',
      'भूसे की गठरी के ऊपर से कूदने के लिए ऊपर स्वाइप करें। रस्सी और कपड़ों की डोरी के नीचे से निकलने के लिए नीचे स्वाइप करें। बैठी गाय और खड़ी साइकिल के ऊपर से कूदें या दूसरी लेन में जाएँ; ठेले से बचने के लिए दूसरी लेन में ही जाएँ। लेन बदलते समय किसी चीज़ के किनारे से टकराने पर आप बस वापस अपनी लेन में आ जाते हैं और पल भर धीमे होते हैं; सीधे सामने से टकराने पर दौड़ ख़त्म।',
      'कीचड़ के गड्ढे में आप पल भर फिसलते हैं: मुड़ नहीं सकते और धीमे हो जाते हैं, और फिसलते हुए किसी चीज़ से टकराए तो दौड़ खत्म। ऊपर से कूदें, या साइकिल या कवच के साथ पार करें।',
      'सिक्कों से साइकिल मीटर भरता है। जब वह चमके, दो बार टैप करें (या एंटर दबाएँ) और लगभग 8 सेकंड साइकिल चलाएँ: रफ़्तार बढ़ती है, और टक्कर लगने पर बस साइकिल छूटती है।',
      'पावर-अप: पतंग कुछ सेकंड सब के ऊपर उड़ाती है और हवा में सिक्के मिलते हैं, स्प्रिंग चप्पल से इतनी ऊँची छलांग लगती है कि ठेला भी पार हो जाए, चुंबक उठाते ही चालू होकर हर लेन के सिक्के खींचता है, 2x सिक्के दोगुने करता है और कवच एक टक्कर झेल लेता है।',
      'बागवान ने आपको आम तोड़ते देख लिया: वह लाठी और कुत्ते के साथ पीछा करता है। वह पीछे रहता है, पर ठोकर लगने या फिसलने के बाद कुछ सेकंड पास आ जाता है, और तब दूसरी ठोकर लगी तो पकड़ लेता है। हीरे सड़क पर कभी-कभार मिलते हैं: अपनी लेन में हो तो उठा लीजिए।',
      'अकेले: जितना दूर हो सके दौड़िए, रोज़ के काम पूरे कीजिए, आज का शब्द अक्षर-अक्षर ढूँढिए, और सिक्कों से अपग्रेड और नए रूप लीजिए। कमाए हुए टोकन से हर दौड़ में एक बार फिर उठ सकते हैं, और टकराने के बाद हीरों से "मुझे बचाओ": उसी दौड़ में पहले 1, फिर 2, फिर 4। आज का रास्ता पूरे दिन सबके लिए एक जैसा रहता है।',
      'रेस: सब एक ही सड़क पर एक साथ दौड़ते हैं और बाकी खिलाड़ी परछाईं की तरह दिखते हैं। सबके पावर-अप एक जैसे, न अपग्रेड, न दोबारा उठना, न "मुझे बचाओ"। सबसे लंबी दौड़ जीतती है; बराबरी पर सिक्के फ़ैसला करते हैं।',
      'हर दौड़ सर्वर पर आपकी चालें दोहराकर जाँची जाती है, इसलिए सिर्फ़ सच्ची दौड़ गिनी जाती है। बीच में छोड़ने पर दौड़ी हुई दूरी बनी रहती है। इसमें कहीं भी असली पैसा नहीं है।',
    ],
  },
  options: OPTIONS,
  errors: ERRORS,
  text: withHit(
    { cart: 'You ran into a handcart', cow: 'You ran into a resting cow', cycle: 'You ran into a parked cycle', haybale: 'You tripped on a hay bale', puddle: 'You slipped in the mud', rope: 'You ran into a rope', laundry: 'You ran into a washing line' },
    { cart: 'आप ठेले से टकरा गए', cow: 'आप बैठी गाय से टकरा गए', cycle: 'आप खड़ी साइकिल से टकरा गए', haybale: 'आप भूसे की गठरी से गिर गए', puddle: 'आप कीचड़ में फिसल गए', rope: 'आप रस्सी से टकरा गए', laundry: 'आप कपड़ों की डोरी से टकरा गए' },
    {
      en: {
        names: { cart: 'Handcart', cow: 'Resting cow', cycle: 'Parked cycle', haybale: 'Hay bale', puddle: 'Mud puddle', rope: 'Rope', laundry: 'Washing line' },
        howTo: { cart: 'change lane', cow: 'jump or change lane', cycle: 'jump or change lane', haybale: 'jump over', puddle: 'jump over', rope: 'slide under', laundry: 'slide under' },
        ride: 'Cycle', kite: 'Kite',
        themes: { morning: 'Morning', evening: 'Evening', festival: 'Mela day', monsoon: 'Monsoon', diwali: 'Diwali', holi: 'Holi', pongal: 'Pongal' },
      },
      hi: {
        names: { cart: 'ठेला', cow: 'बैठी गाय', cycle: 'खड़ी साइकिल', haybale: 'भूसे की गठरी', puddle: 'कीचड़ का गड्ढा', rope: 'रस्सी', laundry: 'कपड़ों की डोरी' },
        howTo: { cart: 'लेन बदलें', cow: 'कूदें या लेन बदलें', cycle: 'कूदें या लेन बदलें', haybale: 'ऊपर से कूदें', puddle: 'ऊपर से कूदें', rope: 'नीचे से फिसलें', laundry: 'नीचे से फिसलें' },
        ride: 'साइकिल', kite: 'पतंग',
        themes: { morning: 'सुबह', evening: 'शाम', festival: 'मेले का दिन', monsoon: 'बरसात', diwali: 'दिवाली', holi: 'होली', pongal: 'पोंगल' },
      },
    },
  ),
};

export default meta;
