// Anagram Race: names, rules, option labels and every player-visible string (en + hi).
const meta = {
  "id": "anagram",
  "shell": {
    "players": false,
    "turnLine": false,
    "timer": false
  },
  "name": {
    "en": "Anagram Race",
    "hi": "शब्द जोड़"
  },
  "tagline": {
    "en": "Same letters for all, make the most words",
    "hi": "सबको एक जैसे अक्षर, सबसे ज़्यादा शब्द बनाएँ"
  },
  "accent": 'color-mix(in srgb, var(--bad) 50%, var(--ink))',
  "players": {
    "min": 1,
    "max": 6
  },
  "rules": {
    "en": [
      "Everyone gets the same letters. Make as many words as you can before time runs out.",
      "Slide across the tiles to make a word and lift to add it, or tap them in order and press Add word. Each tile can be used once in a word.",
      "English words need at least 3 letters. Hindi words need at least 2 aksharas.",
      "Longer words score many more points. The highest score wins.",
      "You see how many words the others have, never which ones, until the end."
    ],
    "hi": [
      "सबको एक जैसे अक्षर मिलते हैं। समय खत्म होने से पहले जितने हो सकें उतने शब्द बनाइए।",
      "अक्षरों पर उंगली फिराकर शब्द बनाइए और उठाते ही वह जुड़ जाएगा, या क्रम से टैप करके शब्द जोड़ें दबाइए। एक शब्द में हर अक्षर एक ही बार लगता है।",
      "अंग्रेज़ी शब्द में कम से कम 3 और हिंदी शब्द में कम से कम 2 अक्षर हों।",
      "लंबे शब्दों पर कहीं ज़्यादा अंक मिलते हैं। सबसे ज़्यादा अंक वाला जीतता है।",
      "खेल खत्म होने तक आप सिर्फ़ यह देखते हैं कि दूसरों ने कितने शब्द बनाए।"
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
    "time": {
      "label": {
        "en": "Time",
        "hi": "समय"
      },
      "values": {
        "60": {
          "en": "1 min",
          "hi": "1 मिनट"
        },
        "90": {
          "en": "90 s",
          "hi": "90 सेकंड"
        },
        "120": {
          "en": "2 min",
          "hi": "2 मिनट"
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
    "too-short": {
      "en": "That word is too short.",
      "hi": "यह शब्द बहुत छोटा है।"
    },
    "not-from-letters": {
      "en": "Use only the letters shown.",
      "hi": "सिर्फ़ दिए गए अक्षर लगाएँ।"
    }
  },
  "text": {
    "en": {
      "you": "You",
      "timeLeft": "Time left",
      "score": "{score} pts · {count}",
      "found": "{n} of {total} words",
      "hint": "Make words of {n} letters or more",
      "missed": "Words nobody found",
      "pick": "Tap the letters",
      "over": "Time is up",
      "mix": "Mix",
      "del": "Delete",
      "send": "Add word"
    },
    "hi": {
      "you": "आप",
      "timeLeft": "बचा समय",
      "score": "{score} अंक · {count}",
      "found": "{total} में से {n} शब्द",
      "hint": "{n} या ज़्यादा अक्षरों के शब्द बनाएँ",
      "missed": "ये शब्द किसी को नहीं मिले",
      "pick": "अक्षरों पर टैप करें",
      "over": "समय खत्म",
      "mix": "घुमाएँ",
      "del": "मिटाएँ",
      "send": "शब्द जोड़ें"
    }
  }
};

export default meta;
