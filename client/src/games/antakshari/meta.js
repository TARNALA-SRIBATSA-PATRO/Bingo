// Antakshari (Words): names, rules, option labels and every player-visible string (en + hi).
const meta = {
  "id": "antakshari",
  "shell": {
    "players": false,
    "turnLine": false,
    "timer": false
  },
  "name": {
    "en": "Antakshari (Words)",
    "hi": "अंताक्षरी (शब्द)"
  },
  "tagline": {
    "en": "Start with the last letter of the word before",
    "hi": "पिछले शब्द के आखिरी अक्षर से शब्द बोलें"
  },
  "accent": 'color-mix(in srgb, var(--brass) 65%, var(--ink-3))',
  "players": {
    "min": 2,
    "max": 8
  },
  "rules": {
    "en": [
      "Players take turns. Your word starts with the last letter of the word before. In Hindi it is the last consonant or vowel, so पानी passes on न.",
      "Choose a category: any word, cities, food or names. The word must be in that list.",
      "A word can be used only once in a game.",
      "Run out of time, or pass, and you lose a life. The last player with a life wins.",
      "If no unused word starts with the last letter, the letter before it is used."
    ],
    "hi": [
      "खिलाड़ी बारी-बारी से खेलते हैं। आपका शब्द पिछले शब्द के आखिरी अक्षर से शुरू होता है। आखिरी अक्षर यानी आखिरी व्यंजन या स्वर, जैसे पानी से न।",
      "श्रेणी चुनिए: कोई भी शब्द, शहर, खाना या नाम। शब्द उसी सूची का होना चाहिए।",
      "एक खेल में कोई शब्द दोबारा नहीं बोला जा सकता।",
      "समय खत्म हो या बारी छोड़ें तो एक जान जाती है। आखिर तक जान बचाने वाला जीतता है।",
      "अगर आखिरी अक्षर से कोई नया शब्द न बचा हो, तो उससे पहले वाला अक्षर लिया जाता है।"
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
    "category": {
      "label": {
        "en": "Category",
        "hi": "श्रेणी"
      },
      "values": {
        "any": {
          "en": "Any word",
          "hi": "कोई भी शब्द"
        },
        "cities": {
          "en": "Cities",
          "hi": "शहर"
        },
        "food": {
          "en": "Food",
          "hi": "खाना"
        },
        "names": {
          "en": "Names",
          "hi": "नाम"
        }
      }
    },
    "time": {
      "label": {
        "en": "Time",
        "hi": "समय"
      },
      "values": {
        "15": {
          "en": "15 s",
          "hi": "15 सेकंड"
        },
        "20": {
          "en": "20 s",
          "hi": "20 सेकंड"
        },
        "30": {
          "en": "30 s",
          "hi": "30 सेकंड"
        }
      }
    },
    "lives": {
      "label": {
        "en": "Lives",
        "hi": "जान"
      },
      "values": {
        "1": {
          "en": "1",
          "hi": "1"
        },
        "2": {
          "en": "2",
          "hi": "2"
        },
        "3": {
          "en": "3",
          "hi": "3"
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
      "en": "That word is not in the list for this category.",
      "hi": "यह शब्द इस श्रेणी की सूची में नहीं है।"
    },
    "already-used": {
      "en": "You already used that word.",
      "hi": "यह शब्द पहले ही इस्तेमाल हो चुका है।"
    },
    "too-short": {
      "en": "That word is too short.",
      "hi": "यह शब्द बहुत छोटा है।"
    },
    "wrong-letter": {
      "en": "It must start with the letter shown.",
      "hi": "शब्द दिखाए गए अक्षर से शुरू होना चाहिए।"
    },
    "not-your-turn": {
      "en": "Wait for your turn.",
      "hi": "अपनी बारी का इंतज़ार करें।"
    }
  },
  "text": {
    "en": {
      "you": "You",
      "yourTurn": "Your turn",
      "theirTurn": "{name} is thinking",
      "startWith": "Start with {ch}",
      "anyLetter": "Any letter",
      "seconds": "{s} s",
      "played": "{name} played {word}",
      "skipped": "No word left with {a}, so use {b}",
      "timeout": "{name} ran out of time and lost a life",
      "timeoutOut": "{name} ran out of time and is out",
      "pass": "{name} passed and lost a life",
      "passOut": "{name} passed and is out",
      "left": "{name} left the game",
      "winner": "{name} won",
      "noWinner": "Nobody won",
      "out": "Out",
      "empty": "The first word can start with any letter",
      "chain": "Words so far",
      "placeholder": "Type your word",
      "wait": "Wait for your turn",
      "passBtn": "Pass"
    },
    "hi": {
      "you": "आप",
      "yourTurn": "आपकी बारी",
      "theirTurn": "{name} की बारी",
      "startWith": "{ch} से शुरू करें",
      "anyLetter": "कोई भी अक्षर",
      "seconds": "{s} से.",
      "played": "{name} ने {word} कहा",
      "skipped": "{a} से कोई शब्द नहीं बचा, इसलिए {b}",
      "timeout": "{name} का समय खत्म, एक जान गई",
      "timeoutOut": "{name} का समय खत्म, खेल से बाहर",
      "pass": "{name} ने बारी छोड़ी, एक जान गई",
      "passOut": "{name} ने बारी छोड़ी, खेल से बाहर",
      "left": "{name} खेल छोड़ गए",
      "winner": "{name} की जीत",
      "noWinner": "कोई नहीं जीता",
      "out": "बाहर",
      "empty": "पहला शब्द किसी भी अक्षर से शुरू हो सकता है",
      "chain": "अब तक के शब्द",
      "placeholder": "अपना शब्द लिखें",
      "wait": "अपनी बारी का इंतज़ार करें",
      "passBtn": "छोड़ें"
    }
  }
};

export default meta;
