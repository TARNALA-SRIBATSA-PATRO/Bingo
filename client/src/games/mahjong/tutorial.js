// mahjong "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// The pairs were picked by the game's own bot for seed 7.
export default {
  "seed": 7,
  "options": {
    "layout": "temple",
    "time": 10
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
      "id": "free",
      "title": {
        "en": "Free tiles",
        "hi": "खुली टाइलें"
      }
    },
    {
      "id": "play",
      "title": {
        "en": "Matching",
        "hi": "जोड़े मिलाना"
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
      "ms": 6500,
      "caption": {
        "en": "Take away all the tiles, two matching tiles at a time.",
        "hi": "दो मिलती टाइलें एक साथ उठाकर सारी टाइलें हटाइए।"
      }
    },
    {
      "chapter": "free",
      "ms": 8500,
      "caption": {
        "en": "A tile is free when nothing is on it and its left or right side is open.",
        "hi": "टाइल तब खुली होती है जब उस पर कुछ न हो और बायाँ या दायाँ किनारा खाली हो।"
      },
      "tap": {
        "sel": ".mj-tile.free",
        "i": 0
      }
    },
    {
      "chapter": "play",
      "ms": 7500,
      "caption": {
        "en": "Tap a free tile, then its match. Both leave the board.",
        "hi": "एक खुली टाइल दबाइए, फिर उसकी जोड़ी। दोनों हट जाती हैं।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "pair",
            "a": 119,
            "b": 132
          },
          "at": 1800,
          "tap": {
            "sel": ".mj-tile[data-t=\"119\"]"
          }
        }
      ]
    },
    {
      "chapter": "play",
      "ms": 7500,
      "caption": {
        "en": "Each pair can uncover new tiles. Open the tall and long rows early.",
        "hi": "हर जोड़ा नई टाइलें खोल सकता है। ऊँचे ढेर और लंबी कतारें पहले खोलिए।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "pair",
            "a": 91,
            "b": 140
          },
          "at": 1800,
          "tap": {
            "sel": ".mj-tile[data-t=\"91\"]"
          }
        },
        {
          "by": "you",
          "move": {
            "type": "pair",
            "a": 131,
            "b": 139
          },
          "at": 4200,
          "tap": {
            "sel": ".mj-tile[data-t=\"131\"]"
          }
        }
      ]
    },
    {
      "chapter": "play",
      "ms": 8000,
      "caption": {
        "en": "Stuck? Shuffle mixes the tiles that are left. You have 3 shuffles.",
        "hi": "अटक गए? फेरबदल बची टाइलों को फिर से मिला देता है। आपके पास 3 फेरबदल हैं।"
      },
      "tap": {
        "sel": ".mj-shuffle"
      }
    },
    {
      "chapter": "win",
      "ms": 8000,
      "caption": {
        "en": "In a race everyone gets the same deal and sees only how many pairs the others have left.",
        "hi": "दौड़ में सबको एक ही बाज़ी मिलती है और दूसरों के सिर्फ़ बचे जोड़े दिखते हैं।"
      },
      "moves": [
        {
          "by": "asha",
          "move": {
            "type": "pair",
            "a": 119,
            "b": 132
          },
          "at": 1500
        },
        {
          "by": "asha",
          "move": {
            "type": "pair",
            "a": 91,
            "b": 140
          },
          "at": 3300
        }
      ]
    },
    {
      "chapter": "win",
      "ms": 7000,
      "caption": {
        "en": "Clear the board first to win. When time runs out, the fewest pairs left wins.",
        "hi": "पहले बोर्ड साफ़ करने वाला जीतता है। समय खत्म होने पर सबसे कम बचे जोड़े वाला।"
      },
      "tap": {
        "sel": ".pk-racers",
        "x": 0.5,
        "y": 0.5
      }
    }
  ]
};
