// Word Ladder: names, rules, option labels and every player-visible string (en + hi).
const meta = {
  "id": "wordladder",
  "shell": {
    "players": false,
    "turnLine": false,
    "timer": false
  },
  "name": {
    "en": "Word Ladder",
    "hi": "शब्द सीढ़ी"
  },
  "tagline": {
    "en": "Change one letter at a time to reach the target",
    "hi": "एक-एक अक्षर बदलकर मंज़िल के शब्द तक पहुँचें"
  },
  "accent": 'var(--info)',
  "players": {
    "min": 1,
    "max": 4
  },
  "rules": {
    "en": [
      "Start from the first word and reach the target word.",
      "Each step changes exactly one letter and must be a real word. In Hindi one akshara changes.",
      "English words have 4 letters. Hindi words have 3 aksharas.",
      "A green tile already matches the target. You can undo a step.",
      "Fastest: the first to arrive wins. Shortest: fewest steps wins, then the earlier arrival."
    ],
    "hi": [
      "पहले शब्द से शुरू करके मंज़िल वाले शब्द तक पहुँचिए।",
      "हर कदम में ठीक एक अक्षरी बदलती है और नया शब्द असली होना चाहिए।",
      "अंग्रेज़ी शब्द 4 अक्षरों के और हिंदी शब्द 3 अक्षरों के होते हैं।",
      "हरा खाना मंज़िल से मिल चुका है। कोई कदम वापस भी ले सकते हैं।",
      "सबसे तेज़: पहले पहुँचने वाला जीतता है। सबसे छोटा: कम कदम वाला, बराबरी पर पहले पहुँचने वाला।"
    ]
  },
  "options": {
    "lang": {
      "label": {
        "en": "Word language",
        "hi": "शब्दों की भाषा"
      },
      "values": {
        "en": {
          "en": "English",
          "hi": "English"
        },
        "hi": {
          "en": "हिंदी",
          "hi": "हिंदी"
        }
      }
    },
    "goal": {
      "label": {
        "en": "Goal",
        "hi": "लक्ष्य"
      },
      "values": {
        "fastest": {
          "en": "Fastest",
          "hi": "सबसे तेज़"
        },
        "shortest": {
          "en": "Shortest",
          "hi": "सबसे छोटा"
        }
      }
    },
    "level": {
      "label": {
        "en": "Level",
        "hi": "स्तर"
      },
      "values": {
        "easy": {
          "en": "Easy",
          "hi": "आसान"
        },
        "medium": {
          "en": "Medium",
          "hi": "मध्यम"
        },
        "hard": {
          "en": "Hard",
          "hi": "कठिन"
        }
      }
    },
    "time": {
      "label": {
        "en": "Time",
        "hi": "समय"
      },
      "values": {
        "90": {
          "en": "90 s",
          "hi": "90 सेकंड"
        },
        "180": {
          "en": "3 min",
          "hi": "3 मिनट"
        },
        "300": {
          "en": "5 min",
          "hi": "5 मिनट"
        }
      }
    }
  },
  "errors": {
    "bad-move": {
      "en": "That move was not understood.",
      "hi": "यह चाल समझ नहीं आई।"
    },
    "game-over": {
      "en": "The game is over.",
      "hi": "खेल खत्म हो गया है।"
    },
    "not-in-game": {
      "en": "You are not playing in this game.",
      "hi": "आप इस खेल में नहीं हैं।"
    },
    "bad-chars": {
      "en": "Use only letters of the word language.",
      "hi": "सिर्फ़ चुनी हुई भाषा के अक्षर लिखें।"
    },
    "not-a-word": {
      "en": "That word is not in the list.",
      "hi": "यह शब्द सूची में नहीं है।"
    },
    "already-used": {
      "en": "You already used that word.",
      "hi": "यह शब्द पहले ही इस्तेमाल हो चुका है।"
    },
    "bad-length": {
      "en": "The word has the wrong number of letters.",
      "hi": "शब्द में अक्षरों की गिनती गलत है।"
    },
    "one-letter": {
      "en": "Change exactly one letter.",
      "hi": "ठीक एक अक्षर बदलें।"
    },
    "already-finished": {
      "en": "You have already arrived.",
      "hi": "आप पहले ही पहुँच चुके हैं।"
    },
    "nothing-to-undo": {
      "en": "Nothing to undo.",
      "hi": "वापस लेने को कुछ नहीं।"
    },
    "too-many-steps": {
      "en": "Too many steps. Undo some.",
      "hi": "बहुत कदम हो गए। कुछ वापस लें।"
    }
  },
  "text": {
    "en": {
      "you": "You",
      "timeLeft": "Time left",
      "steps": "{n} steps",
      "done": "Done in {n}",
      "fastest": "Fastest wins · best {n} steps",
      "shortest": "Shortest wins · best {n} steps",
      "target": "Target",
      "solution": "One best way: {path}",
      "arrived": "You arrived. Waiting for the others",
      "typing": "Your next word {word}",
      "undo": "Undo step"
    },
    "hi": {
      "you": "आप",
      "timeLeft": "बचा समय",
      "steps": "{n} कदम",
      "done": "{n} में पूरा",
      "fastest": "सबसे तेज़ · कम से कम {n} कदम",
      "shortest": "सबसे छोटा · कम से कम {n} कदम",
      "target": "मंज़िल",
      "solution": "एक सबसे छोटा रास्ता: {path}",
      "arrived": "आप पहुँच गए। बाकी का इंतज़ार",
      "typing": "आपका अगला शब्द {word}",
      "undo": "कदम वापस लें"
    }
  }
};

export default meta;
