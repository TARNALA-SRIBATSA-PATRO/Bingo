// Anagram Race "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
export default {
  "seed": 5,
  "options": {
    "lang": "en",
    "time": 120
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
      "id": "words",
      "title": {
        "en": "Making words",
        "hi": "शब्द बनाना"
      }
    },
    {
      "id": "score",
      "title": {
        "en": "Scoring",
        "hi": "अंक"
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
      "ms": 7000,
      "caption": {
        "en": "Everyone gets the same letters. Make as many words as you can before time ends.",
        "hi": "सबको एक जैसे अक्षर मिलते हैं। समय खत्म होने से पहले ज़्यादा से ज़्यादा शब्द बनाइए।"
      }
    },
    {
      "chapter": "words",
      "ms": 7500,
      "caption": {
        "en": "Tap the tiles in order, then press Add word, or slide across them and lift. Each tile is used once in a word.",
        "hi": "अक्षरों पर क्रम से टैप करके शब्द जोड़ें दबाएँ, या उन पर उंगली फिराकर छोड़ दें। एक शब्द में हर अक्षर एक बार।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "word",
            "word": "toe"
          },
          "at": 3000
        }
      ]
    },
    {
      "chapter": "words",
      "ms": 6500,
      "caption": {
        "en": "Keep going. Short words are quick to find.",
        "hi": "लगे रहिए। छोटे शब्द जल्दी मिल जाते हैं।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "word",
            "word": "hoe"
          },
          "at": 2000
        }
      ]
    },
    {
      "chapter": "score",
      "ms": 7500,
      "caption": {
        "en": "Longer words score many more points, so look for them.",
        "hi": "लंबे शब्दों पर कहीं ज़्यादा अंक मिलते हैं, उन्हें खोजिए।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "word",
            "word": "torches"
          },
          "at": 2500
        }
      ]
    },
    {
      "chapter": "score",
      "ms": 7000,
      "caption": {
        "en": "You see how many words your friends have, but not which ones.",
        "hi": "दोस्तों के शब्दों की गिनती दिखती है, शब्द नहीं।"
      },
      "moves": [
        {
          "by": "asha",
          "move": {
            "type": "word",
            "word": "hot"
          },
          "at": 2000
        }
      ]
    },
    {
      "chapter": "win",
      "ms": 6500,
      "caption": {
        "en": "When the clock stops, the highest score wins.",
        "hi": "घड़ी रुकते ही सबसे ज़्यादा अंक वाला जीतता है।"
      }
    }
  ]
};
