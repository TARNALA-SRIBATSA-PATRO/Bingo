// Word Ladder "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
export default {
  "seed": 6,
  "options": {
    "lang": "en",
    "goal": "fastest",
    "level": "medium",
    "time": 300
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
      "id": "step",
      "title": {
        "en": "A step",
        "hi": "एक कदम"
      }
    },
    {
      "id": "undo",
      "title": {
        "en": "Going back",
        "hi": "वापस लेना"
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
        "en": "Climb from the first word to the target word shown at the top.",
        "hi": "पहले शब्द से ऊपर दिखाए गए मंज़िल के शब्द तक पहुँचिए।"
      }
    },
    {
      "chapter": "step",
      "ms": 8000,
      "caption": {
        "en": "Change exactly one letter. The new word must be real.",
        "hi": "ठीक एक अक्षर बदलिए। नया शब्द असली होना चाहिए।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "step",
            "word": "flag"
          },
          "at": 2500
        }
      ]
    },
    {
      "chapter": "step",
      "ms": 7000,
      "caption": {
        "en": "Green tiles already match the target.",
        "hi": "हरे खाने मंज़िल से मिल चुके हैं।"
      }
    },
    {
      "chapter": "undo",
      "ms": 7000,
      "caption": {
        "en": "A poor step can be taken back with Undo step.",
        "hi": "गलत कदम को कदम वापस लें से हटाया जा सकता है।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "undo"
          },
          "at": 2500
        }
      ]
    },
    {
      "chapter": "win",
      "ms": 9000,
      "caption": {
        "en": "The first to reach the target wins. In the shortest goal, fewest steps wins.",
        "hi": "पहले पहुँचने वाला जीतता है। सबसे छोटा वाले खेल में कम कदम जीतते हैं।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "step",
            "word": "flag"
          },
          "at": 1500
        },
        {
          "by": "you",
          "move": {
            "type": "step",
            "word": "slag"
          },
          "at": 2600
        },
        {
          "by": "you",
          "move": {
            "type": "step",
            "word": "stag"
          },
          "at": 3700
        },
        {
          "by": "you",
          "move": {
            "type": "step",
            "word": "star"
          },
          "at": 4800
        }
      ]
    }
  ]
};
