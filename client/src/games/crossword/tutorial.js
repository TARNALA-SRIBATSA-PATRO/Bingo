// Crossword "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
export default {
  "seed": 3,
  "options": {
    "lang": "en",
    "size": 7,
    "mode": "race",
    "time": 900,
    "helps": 3
  },
  "players": [
    {
      "id": "you",
      "name": {
        "en": "You",
        "hi": "आप"
      }
    },
    {
      "id": "asha",
      "name": {
        "en": "Asha",
        "hi": "आशा"
      },
      "isBot": true
    }
  ],
  "me": "you",
  "chapters": [
    {
      "id": "goal",
      "title": {
        "en": "The goal",
        "hi": "खेल का मकसद"
      }
    },
    {
      "id": "fill",
      "title": {
        "en": "Filling in",
        "hi": "भरना"
      }
    },
    {
      "id": "help",
      "title": {
        "en": "Helps",
        "hi": "मदद"
      }
    },
    {
      "id": "win",
      "title": {
        "en": "Winning",
        "hi": "जीत"
      }
    }
  ],
  "steps": [
    {
      "chapter": "goal",
      "ms": 7500,
      "caption": {
        "en": "Every game brings a new crossword. Fill all the squares from the clues.",
        "hi": "हर खेल में नई पहेली आती है। संकेत पढ़कर सारे खाने भरिए।"
      }
    },
    {
      "chapter": "goal",
      "ms": 7000,
      "caption": {
        "en": "Tap a square to see its clue. Tap again to turn from across to down.",
        "hi": "संकेत देखने के लिए खाने पर टैप करें। आड़े से खड़े के लिए दोबारा टैप करें।"
      }
    },
    {
      "chapter": "fill",
      "ms": 8000,
      "caption": {
        "en": "Type the answer with the keys. The cursor moves along the word.",
        "hi": "कुंजियों से जवाब लिखिए। कर्सर शब्द के साथ आगे बढ़ता है।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "set",
            "cell": 0,
            "ch": "b"
          },
          "at": 1200
        },
        {
          "by": "you",
          "move": {
            "type": "set",
            "cell": 1,
            "ch": "r"
          },
          "at": 1800
        },
        {
          "by": "you",
          "move": {
            "type": "set",
            "cell": 2,
            "ch": "i"
          },
          "at": 2400
        },
        {
          "by": "you",
          "move": {
            "type": "set",
            "cell": 3,
            "ch": "d"
          },
          "at": 3000
        },
        {
          "by": "you",
          "move": {
            "type": "set",
            "cell": 4,
            "ch": "g"
          },
          "at": 3600
        },
        {
          "by": "you",
          "move": {
            "type": "set",
            "cell": 5,
            "ch": "e"
          },
          "at": 4200
        }
      ]
    },
    {
      "chapter": "help",
      "ms": 8000,
      "caption": {
        "en": "Not sure? Check marks wrong letters in red, and costs one help.",
        "hi": "पक्का नहीं है? जाँचें से गलत अक्षर लाल हो जाते हैं, एक मदद खर्च होती है।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "set",
            "cell": 8,
            "ch": "z"
          },
          "at": 1200
        },
        {
          "by": "you",
          "move": {
            "type": "check",
            "entry": 4
          },
          "at": 3200
        }
      ]
    },
    {
      "chapter": "help",
      "ms": 7000,
      "caption": {
        "en": "Reveal fills one letter for you and locks it.",
        "hi": "खोलें से एक अक्षर अपने आप भर जाता है और पक्का हो जाता है।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "reveal",
            "cell": 8
          },
          "at": 1800
        }
      ]
    },
    {
      "chapter": "win",
      "ms": 8500,
      "caption": {
        "en": "In a race the first correct grid wins. Together, you share one grid and win as a team.",
        "hi": "मुकाबले में पहले सही भरने वाला जीतता है। साथ में खेलें तो एक पहेली है और सब साथ जीतते हैं।"
      }
    }
  ]
};
