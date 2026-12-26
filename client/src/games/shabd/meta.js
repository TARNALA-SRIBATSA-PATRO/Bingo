// Shabd: names, rules, option labels and every player-visible string (en + hi).
const meta = {
  "id": "shabd",
  "shell": {
    "players": false,
    "turnLine": false,
    "timer": false
  },
  "name": {
    "en": "Shabd",
    "hi": "शब्द"
  },
  "tagline": {
    "en": "Find the hidden five letter word in six tries",
    "hi": "छह कोशिशों में पाँच अक्षरों का छिपा शब्द खोजें"
  },
  "accent": 'color-mix(in srgb, var(--ok) 75%, var(--ink))',
  "players": {
    "min": 1,
    "max": 6
  },
  "rules": {
    "en": [
      "Guess the hidden five letter word. You have six tries.",
      "After a try each tile turns over. A full dot means right letter, right place. A ring means the letter is elsewhere in the word. A dark tile means it is not there.",
      "In Hindi a letter is one akshara, such as का or क्ष. A square mark means the consonant is right in that place but the matra is not.",
      "Everyone gets the same word. Fewest tries wins, and a tie goes to the earlier finish.",
      "The daily word changes at midnight in India. Practice gives a new word every game."
    ],
    "hi": [
      "पाँच अक्षरों का छिपा शब्द पहचानिए। आपके पास छह कोशिशें हैं।",
      "हर कोशिश के बाद खाने पलटते हैं। भरा गोला मतलब सही अक्षर सही जगह। खाली गोला मतलब अक्षर शब्द में कहीं और है। गहरा खाना मतलब अक्षर शब्द में नहीं है।",
      "हिंदी में एक अक्षर एक अक्षरी होता है, जैसे का या क्ष। चौकोर निशान मतलब उस जगह व्यंजन सही है पर मात्रा नहीं।",
      "सबको एक ही शब्द मिलता है। कम कोशिश वाला जीतता है, बराबरी पर पहले पूरा करने वाला।",
      "आज का शब्द भारत में आधी रात को बदलता है। अभ्यास में हर खेल में नया शब्द मिलता है।"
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
    "word": {
      "label": {
        "en": "Word",
        "hi": "शब्द"
      },
      "values": {
        "daily": {
          "en": "Today’s word",
          "hi": "आज का शब्द"
        },
        "random": {
          "en": "Practice word",
          "hi": "अभ्यास शब्द"
        }
      }
    },
    "time": {
      "label": {
        "en": "Time",
        "hi": "समय"
      },
      "values": {
        "180": {
          "en": "3 min",
          "hi": "3 मिनट"
        },
        "300": {
          "en": "5 min",
          "hi": "5 मिनट"
        },
        "600": {
          "en": "10 min",
          "hi": "10 मिनट"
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
      "en": "The word needs five letters.",
      "hi": "शब्द में पाँच अक्षर चाहिए।"
    },
    "no-tries": {
      "en": "You have no tries left.",
      "hi": "आपकी कोशिशें खत्म हो गई हैं।"
    }
  },
  "text": {
    "en": {
      "you": "You",
      "timeLeft": "Time left",
      "daily": "Daily word {day}",
      "random": "Practice word",
      "solved": "Solved",
      "solvedWait": "Solved. Waiting for the others",
      "outWait": "No tries left. Waiting for the others",
      "answerWas": "The word was {word}",
      "empty": "Empty",
      "marks": {
        "hit": "right place",
        "near": "elsewhere in the word",
        "part": "right consonant, other matra",
        "miss": "not in the word"
      }
    },
    "hi": {
      "you": "आप",
      "timeLeft": "बचा समय",
      "daily": "आज का शब्द {day}",
      "random": "अभ्यास शब्द",
      "solved": "हल किया",
      "solvedWait": "हल हो गया। बाकी का इंतज़ार",
      "outWait": "कोशिशें खत्म। बाकी का इंतज़ार",
      "answerWas": "शब्द था {word}",
      "empty": "खाली",
      "marks": {
        "hit": "सही जगह",
        "near": "शब्द में कहीं और",
        "part": "व्यंजन सही, मात्रा अलग",
        "miss": "शब्द में नहीं"
      }
    }
  }
};

export default meta;
