// Crossword: names, rules, option labels and every player-visible string (en + hi).
const meta = {
  "id": "crossword",
  "shell": {
    "players": false,
    "turnLine": false,
    "timer": false
  },
  "name": {
    "en": "Crossword",
    "hi": "वर्ग पहेली"
  },
  "tagline": {
    "en": "Fill a fresh crossword, against friends or with them",
    "hi": "नई वर्ग पहेली भरें, दोस्तों से मुकाबला या साथ मिलकर"
  },
  "accent": 'color-mix(in srgb, var(--brass) 65%, var(--info))',
  "players": {
    "min": 1,
    "max": 4
  },
  "rules": {
    "en": [
      "Every game builds a new crossword from plain clues.",
      "Tap a square to choose it. Tap it again to turn between across and down.",
      "In Hindi each square holds one akshara. Type the consonant, then its matra.",
      "Race: the first fully correct grid wins. At the time limit, the most correct squares wins.",
      "Together: everyone shares one grid and wins if it is finished in time.",
      "A help checks a word, marking wrong letters, or reveals one square."
    ],
    "hi": [
      "हर खेल में आसान संकेतों वाली नई पहेली बनती है।",
      "खाना चुनने के लिए उस पर टैप करें। दोबारा टैप करने से आड़ा और खड़ा बदलता है।",
      "हिंदी में हर खाने में एक अक्षरी आती है। पहले व्यंजन लिखें, फिर मात्रा।",
      "मुकाबला: सबसे पहले पूरी पहेली सही भरने वाला जीतता है। समय खत्म होने पर सबसे ज़्यादा सही खाने वाला।",
      "साथ में: सबकी एक ही पहेली होती है, समय में पूरी हो जाए तो सब जीतते हैं।",
      "एक मदद से किसी शब्द की जाँच करें या एक खाना खुलवाएँ।"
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
    "size": {
      "label": {
        "en": "Grid",
        "hi": "आकार"
      },
      "values": {
        "7": {
          "en": "7 by 7",
          "hi": "7 गुणा 7"
        },
        "9": {
          "en": "9 by 9",
          "hi": "9 गुणा 9"
        }
      }
    },
    "mode": {
      "label": {
        "en": "Play",
        "hi": "खेलने का तरीका"
      },
      "values": {
        "race": {
          "en": "Race",
          "hi": "मुकाबला"
        },
        "together": {
          "en": "Together",
          "hi": "साथ में"
        }
      }
    },
    "time": {
      "label": {
        "en": "Time",
        "hi": "समय"
      },
      "values": {
        "300": {
          "en": "5 min",
          "hi": "5 मिनट"
        },
        "600": {
          "en": "10 min",
          "hi": "10 मिनट"
        },
        "900": {
          "en": "15 min",
          "hi": "15 मिनट"
        }
      }
    },
    "helps": {
      "label": {
        "en": "Helps",
        "hi": "मदद"
      },
      "values": {
        "0": {
          "en": "None",
          "hi": "नहीं"
        },
        "3": {
          "en": "3",
          "hi": "3"
        },
        "6": {
          "en": "6",
          "hi": "6"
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
    "cell-locked": {
      "en": "That square is already revealed.",
      "hi": "यह खाना पहले ही खुल चुका है।"
    },
    "no-change": {
      "en": "Nothing to change there.",
      "hi": "वहाँ बदलने को कुछ नहीं।"
    },
    "no-helps": {
      "en": "No helps left.",
      "hi": "कोई मदद नहीं बची।"
    },
    "nothing-to-check": {
      "en": "Write something in the word first.",
      "hi": "पहले शब्द में कुछ लिखें।"
    }
  },
  "text": {
    "en": {
      "you": "You",
      "timeLeft": "Time left",
      "across": "across",
      "down": "down",
      "race": "Race",
      "together": "Together",
      "check": "Check",
      "reveal": "Reveal",
      "helps": "{n} left",
      "prev": "Previous clue",
      "next": "Next clue",
      "allClues": "All clues",
      "close": "Close",
      "solved": "Solved",
      "timeUp": "Time is up",
      "notRight": "All filled, but something is not right",
      "cell": "Row {row}, column {col}: {ch}",
      "blank": "empty"
    },
    "hi": {
      "you": "आप",
      "timeLeft": "बचा समय",
      "across": "आड़ा",
      "down": "खड़ा",
      "race": "मुकाबला",
      "together": "साथ में",
      "check": "जाँचें",
      "reveal": "खोलें",
      "helps": "{n} बाकी",
      "prev": "पिछला संकेत",
      "next": "अगला संकेत",
      "allClues": "सारे संकेत",
      "close": "बंद करें",
      "solved": "पहेली पूरी हुई",
      "timeUp": "समय खत्म",
      "notRight": "सब भर गया, पर कुछ गलत है",
      "cell": "पंक्ति {row}, स्तंभ {col}: {ch}",
      "blank": "खाली"
    }
  }
};

export default meta;
