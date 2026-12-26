// Chess: name, rules and every player-visible string (en + hi).
export default {
  id: "chess",
  // The board shows these itself; the room shell leaves them out (pages/GameRoom.jsx).
  shell: { players: false, turnLine: false, timer: false },
  name: {
    en: "Chess",
    hi: "शतरंज"
  },
  tagline: {
    en: "Classic chess with clocks",
    hi: "घड़ी के साथ क्लासिक शतरंज"
  },
  accent: 'color-mix(in srgb, var(--brass) 55%, var(--ink-3))',
  rules: {
    en: [
      "White moves first. Tap a piece, then a highlighted square, or drag it.",
      "Checkmate the other king to win. A move that leaves your own king in check is not allowed.",
      "Castling, en passant and promotion follow the standard rules.",
      "Each player has a clock. If yours runs out, you lose, unless the other side cannot mate.",
      "Stalemate, too little material, the same position three times, or 50 moves without a capture or pawn move is a draw.",
      "You can offer a draw or resign at any time.",
      "While the other side thinks, you can pick a piece and a square to queue your next move. It is played the moment your turn comes, if it is still legal. Tap anywhere else to cancel it."
    ],
    hi: [
      "सफ़ेद पहले चलता है। मोहरे पर टैप करें, फिर चमकते खाने पर, या उसे खींचें।",
      "जीतने के लिए दूसरे राजा को शह-मात दें। अपने राजा को शह में छोड़ने वाली चाल नहीं चल सकते।",
      "कैसलिंग, अंपासां और प्रमोशन सामान्य नियमों से होते हैं।",
      "हर खिलाड़ी की घड़ी चलती है। समय ख़त्म होने पर हार, जब तक सामने वाला मात न दे सकता हो।",
      "स्टेलमेट, कम मोहरे, एक ही स्थिति तीन बार, या 50 चालें बिना कटौती या प्यादे की चाल पर बराबरी।",
      "आप कभी भी बराबरी का प्रस्ताव दे सकते हैं या हार मान सकते हैं।",
      "सामने वाला सोच रहा हो तब आप मोहरा और खाना चुनकर अगली चाल पहले से तय कर सकते हैं। आपकी बारी आते ही, अगर चाल तब भी सही है, तो चल दी जाती है। रद्द करने के लिए कहीं और टैप करें।"
    ]
  },
  options: {
    time: {
      label: {
        en: "Time control",
        hi: "समय"
      },
      values: {
        "3+2": {
          en: "3 min + 2 s",
          hi: "3 मिनट + 2 सेकंड"
        },
        "5+0": {
          en: "5 min",
          hi: "5 मिनट"
        },
        "10+0": {
          en: "10 min",
          hi: "10 मिनट"
        },
        "15+10": {
          en: "15 min + 10 s",
          hi: "15 मिनट + 10 सेकंड"
        }
      }
    }
  },
  text: {
    youWin: {
      en: "You win",
      hi: "आप जीते"
    },
    theyWin: {
      en: "{name} wins",
      hi: "{name} जीते"
    },
    drawResult: {
      en: "Draw",
      hi: "बराबरी"
    },
    thinking: {
      en: "{name} is thinking",
      hi: "{name} सोच रहे हैं"
    },
    theirTurnName: {
      en: "{name} to move",
      hi: "{name} की चाल"
    },
    boardLabel: {
      en: "Chess board",
      hi: "शतरंज की बिसात"
    },
    square: {
      en: "{sq}, {piece}",
      hi: "{sq}, {piece}"
    },
    empty: {
      en: "{sq}, empty",
      hi: "{sq}, खाली"
    },
    wait: {
      en: "Waiting",
      hi: "इंतज़ार"
    },
    stuck: { en: 'That piece cannot move right now', hi: 'यह मोहरा अभी नहीं चल सकता' },
    stuckCheck: { en: 'Your king is in check. Get it out first', hi: 'आपका राजा शह में है। पहले उसे बचाएँ' },
    review: { en: 'Replay the game', hi: 'खेल दोबारा देखें' },
    first: { en: 'First position', hi: 'शुरुआती स्थिति' },
    prev: { en: 'Previous move', hi: 'पिछली चाल' },
    next: { en: 'Next move', hi: 'अगली चाल' },
    end: { en: 'Final position', hi: 'आखिरी स्थिति' },
    yourMove: {
      en: "Your move",
      hi: "आपकी चाल"
    },
    theirMove: {
      en: "Their move",
      hi: "उनकी चाल"
    },
    check: {
      en: "Check",
      hi: "शह"
    },
    resign: {
      en: "Resign",
      hi: "हार मानें"
    },
    offerDraw: {
      en: "Offer draw",
      hi: "बराबरी"
    },
    accept: {
      en: "Accept",
      hi: "मानें"
    },
    decline: {
      en: "Decline",
      hi: "मना करें"
    },
    cancel: {
      en: "Cancel",
      hi: "रद्द करें"
    },
    confirmResign: {
      en: "Resign this game?",
      hi: "यह खेल छोड़ें?"
    },
    confirmDraw: {
      en: "Offer a draw?",
      hi: "बराबरी का प्रस्ताव दें?"
    },
    yes: {
      en: "Yes",
      hi: "हाँ"
    },
    drawOffered: {
      en: "Draw offered",
      hi: "बराबरी का प्रस्ताव भेजा"
    },
    theyOffer: {
      en: "Your opponent offers a draw",
      hi: "सामने वाला बराबरी चाहता है"
    },
    declined: {
      en: "Draw declined",
      hi: "बराबरी नहीं मानी"
    },
    promoteTo: {
      en: "Promote to",
      hi: "किसमें बदलें"
    },
    flip: {
      en: "Flip board",
      hi: "बिसात घुमाएँ"
    },
    premoveSet: {
      en: "Premove {from} to {to}",
      hi: "अगली चाल तय: {from} से {to}"
    },
    moves: {
      en: "Moves",
      hi: "चालें"
    },
    white: {
      en: "White",
      hi: "सफ़ेद"
    },
    black: {
      en: "Black",
      hi: "काला"
    },
    you: {
      en: "You",
      hi: "आप"
    },
    pieces: {
      q: {
        en: "Queen",
        hi: "वज़ीर"
      },
      r: {
        en: "Rook",
        hi: "हाथी"
      },
      b: {
        en: "Bishop",
        hi: "ऊँट"
      },
      n: {
        en: "Knight",
        hi: "घोड़ा"
      },
      k: {
        en: "King",
        hi: "राजा"
      },
      p: {
        en: "Pawn",
        hi: "प्यादा"
      }
    },
    reasons: {
      checkmate: {
        en: "Checkmate",
        hi: "शह-मात"
      },
      stalemate: {
        en: "Stalemate",
        hi: "स्टेलमेट"
      },
      insufficient: {
        en: "Not enough material",
        hi: "मात के लिए मोहरे कम"
      },
      threefold: {
        en: "Same position three times",
        hi: "एक ही स्थिति तीन बार"
      },
      "fifty-move": {
        en: "50 moves without progress",
        hi: "50 चालें बिना प्रगति"
      },
      resign: {
        en: "Resigned",
        hi: "हार मान ली"
      },
      agreement: {
        en: "Draw agreed",
        hi: "बराबरी पर सहमति"
      },
      timeout: {
        en: "Out of time",
        hi: "समय ख़त्म"
      },
      "timeout-insufficient": {
        en: "Out of time, but no mate possible",
        hi: "समय ख़त्म, पर मात संभव नहीं"
      },
      left: {
        en: "Opponent left",
        hi: "सामने वाला चला गया"
      }
    }
  },
  errors: {
    "not-your-turn": {
      en: "Wait for your turn",
      hi: "अपनी बारी का इंतज़ार करें"
    },
    "illegal-move": {
      en: "That move is not allowed",
      hi: "यह चाल नहीं चल सकते"
    },
    "no-piece": {
      en: "There is no piece there",
      hi: "वहाँ कोई मोहरा नहीं है"
    },
    "not-your-piece": {
      en: "That is not your piece",
      hi: "यह आपका मोहरा नहीं है"
    },
    "bad-square": {
      en: "Unknown square",
      hi: "अनजान खाना"
    },
    "bad-move": {
      en: "That move could not be read",
      hi: "चाल समझ नहीं आई"
    },
    "promo-required": {
      en: "Pick a piece to promote to",
      hi: "प्रमोशन के लिए मोहरा चुनें"
    },
    "bad-promo": {
      en: "That promotion is not allowed",
      hi: "यह प्रमोशन नहीं हो सकता"
    },
    "game-over": {
      en: "The game is over",
      hi: "खेल ख़त्म हो गया"
    },
    "not-a-player": {
      en: "You are watching this game",
      hi: "आप यह खेल देख रहे हैं"
    },
    "no-draw-offer": {
      en: "There is no draw offer",
      hi: "कोई बराबरी प्रस्ताव नहीं है"
    },
    "draw-already-offered": {
      en: "You already offered a draw",
      hi: "आप पहले ही प्रस्ताव दे चुके हैं"
    },
    "draw-pending": {
      en: "Answer the draw offer first",
      hi: "पहले बराबरी प्रस्ताव का जवाब दें"
    },
    "too-many-offers": {
      en: "No more draw offers this game",
      hi: "इस खेल में और प्रस्ताव नहीं"
    }
  },
  players: {
    min: 2,
    max: 2
  }
};
