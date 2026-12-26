// Antakshari "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
export default {
  "seed": 2,
  "options": {
    "lang": "en",
    "category": "any",
    "time": 30,
    "lives": 2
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
      "id": "chain",
      "title": {
        "en": "The chain",
        "hi": "कड़ी"
      }
    },
    {
      "id": "time",
      "title": {
        "en": "Time and lives",
        "hi": "समय और जान"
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
        "en": "Players take turns saying words. Choose any word, cities, food or names.",
        "hi": "खिलाड़ी बारी-बारी से शब्द बोलते हैं। कोई भी शब्द, शहर, खाना या नाम चुनिए।"
      }
    },
    {
      "chapter": "chain",
      "ms": 6500,
      "caption": {
        "en": "You start. Any letter is fine for the first word.",
        "hi": "शुरुआत आपकी। पहले शब्द के लिए कोई भी अक्षर चलेगा।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "word",
            "text": "mango"
          },
          "at": 2000
        }
      ]
    },
    {
      "chapter": "chain",
      "ms": 7000,
      "caption": {
        "en": "The next word starts with the last letter. Mango ends in O, so Asha says orange.",
        "hi": "अगला शब्द आखिरी अक्षर से शुरू होता है। mango का आखिरी अक्षर O है, तो आशा orange कहती हैं।"
      },
      "moves": [
        {
          "by": "asha",
          "move": {
            "type": "word",
            "text": "orange"
          },
          "at": 3000
        }
      ]
    },
    {
      "chapter": "chain",
      "ms": 6000,
      "caption": {
        "en": "Now E. A word can never be used twice.",
        "hi": "अब E से। कोई शब्द दोबारा नहीं चलता।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "word",
            "text": "elephant"
          },
          "at": 2000
        }
      ]
    },
    {
      "chapter": "time",
      "ms": 8000,
      "caption": {
        "en": "Run out of time or press Pass and you lose a life.",
        "hi": "समय खत्म हो या छोड़ें दबाएँ, तो एक जान जाती है।"
      },
      "moves": [
        {
          "by": "asha",
          "move": {
            "type": "pass"
          },
          "at": 3000
        }
      ]
    },
    {
      "chapter": "win",
      "ms": 8000,
      "caption": {
        "en": "The same letter stays. The last player with a life left wins.",
        "hi": "आखिर तक जान बचाने वाला खिलाड़ी जीतता है।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "word",
            "text": "tiger"
          },
          "at": 2500
        }
      ]
    }
  ]
};
