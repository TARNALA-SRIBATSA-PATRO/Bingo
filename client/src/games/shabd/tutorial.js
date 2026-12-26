// Shabd "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
export default {
  "seed": 4,
  "options": {
    "word": "random",
    "lang": "en",
    "time": 600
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
      "id": "marks",
      "title": {
        "en": "The marks",
        "hi": "निशान"
      }
    },
    {
      "id": "race",
      "title": {
        "en": "The race",
        "hi": "मुकाबला"
      }
    },
    {
      "id": "win",
      "title": {
        "en": "Solving",
        "hi": "हल करना"
      }
    }
  ],
  "steps": [
    {
      "chapter": "goal",
      "ms": 7000,
      "caption": {
        "en": "Everyone looks for the same hidden five letter word. You have six tries.",
        "hi": "सब एक ही छिपा हुआ पाँच अक्षरों का शब्द खोजते हैं। आपके पास छह कोशिशें हैं।"
      }
    },
    {
      "chapter": "goal",
      "ms": 6000,
      "caption": {
        "en": "Type a real five letter word and press Enter.",
        "hi": "पाँच अक्षरों का शब्द लिखिए और भेजें दबाइए।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "guess",
            "word": "bread"
          },
          "at": 1800
        }
      ]
    },
    {
      "chapter": "marks",
      "ms": 9000,
      "caption": {
        "en": "A full dot is a right letter in the right place. A ring is a letter that sits elsewhere.",
        "hi": "भरा गोला मतलब अक्षर सही जगह पर है। खाली गोला मतलब अक्षर शब्द में कहीं और है।"
      }
    },
    {
      "chapter": "marks",
      "ms": 7500,
      "caption": {
        "en": "A dark tile is not in the word. The keys take the same colours to help you.",
        "hi": "गहरा खाना मतलब अक्षर शब्द में नहीं है। कुंजियाँ भी यही रंग दिखाती हैं।"
      }
    },
    {
      "chapter": "race",
      "ms": 7000,
      "caption": {
        "en": "Your friends guess at the same time. You see their marks, never their letters.",
        "hi": "दोस्त भी साथ-साथ अनुमान लगाते हैं। उनके निशान दिखते हैं, अक्षर नहीं।"
      },
      "moves": [
        {
          "by": "asha",
          "move": {
            "type": "guess",
            "word": "accra"
          },
          "at": 2000
        }
      ]
    },
    {
      "chapter": "race",
      "ms": 6500,
      "caption": {
        "en": "Use what you learned. Keep the good letters and try new ones.",
        "hi": "जो पता चला उसका फ़ायदा लीजिए। सही अक्षर रखिए और नए आज़माइए।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "guess",
            "word": "false"
          },
          "at": 2000
        }
      ]
    },
    {
      "chapter": "win",
      "ms": 8000,
      "caption": {
        "en": "All five in place. The fewest tries wins, and a tie goes to whoever finished first.",
        "hi": "पाँचों अक्षर सही जगह। कम कोशिश वाला जीतता है, बराबरी पर पहले पूरा करने वाला।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "guess",
            "word": "value"
          },
          "at": 2000
        }
      ]
    }
  ]
};
