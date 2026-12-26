// blockpuzzle "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// The moves were worked out by the game's own bot for seed 7.
export default {
  "seed": 7,
  "options": {
    "time": 5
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
      "id": "rule",
      "title": {
        "en": "The rule",
        "hi": "नियम"
      }
    },
    {
      "id": "play",
      "title": {
        "en": "Playing",
        "hi": "खेलना"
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
        "en": "Fit wooden pieces on the board and score as much as you can.",
        "hi": "लकड़ी के टुकड़े बोर्ड पर बिठाइए और ज़्यादा से ज़्यादा अंक बनाइए।"
      }
    },
    {
      "chapter": "rule",
      "ms": 8000,
      "caption": {
        "en": "A full row or column clears and makes room. The game ends when nothing fits.",
        "hi": "पूरी भरी पंक्ति या स्तंभ साफ़ होकर जगह बनाता है। कुछ न बैठे तो खेल खत्म।"
      }
    },
    {
      "chapter": "play",
      "ms": 7000,
      "caption": {
        "en": "Drag a piece from the tray. The faint copy shows where it will land.",
        "hi": "ट्रे से टुकड़ा खींचिए। हल्की परछाईं बताती है कि वह कहाँ बैठेगा।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "place",
            "slot": 1,
            "r": 8,
            "c": 0
          },
          "at": 1800,
          "tap": {
            "sel": ".bp-slot",
            "i": 1,
            "to": {
              "sel": ".bp-cell",
              "i": 80
            }
          }
        }
      ]
    },
    {
      "chapter": "play",
      "ms": 8000,
      "caption": {
        "en": "Keep a gap for the big square and long bars. Several lines at once score more.",
        "hi": "बड़े चौकोर और लंबी पट्टी के लिए जगह बचाइए। एक साथ कई लाइनें ज़्यादा अंक देती हैं।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "place",
            "slot": 0,
            "r": 9,
            "c": 2
          },
          "at": 1800,
          "tap": {
            "sel": ".bp-slot",
            "i": 0,
            "to": {
              "sel": ".bp-cell",
              "i": 92
            }
          }
        },
        {
          "by": "you",
          "move": {
            "type": "place",
            "slot": 2,
            "r": 8,
            "c": 1
          },
          "at": 3600,
          "tap": {
            "sel": ".bp-slot",
            "i": 2,
            "to": {
              "sel": ".bp-cell",
              "i": 81
            }
          }
        },
        {
          "by": "asha",
          "move": {
            "type": "place",
            "slot": 1,
            "r": 8,
            "c": 0
          },
          "at": 5600
        }
      ]
    },
    {
      "chapter": "win",
      "ms": 8000,
      "caption": {
        "en": "Playing alone there is no clock, and Undo and Hint are there when you are stuck. Your best is saved on this device.",
        "hi": "अकेले खेलने पर समय सीमा नहीं होती, और अटकने पर वापस और संकेत मिलते हैं। आपका सबसे अच्छा रिकॉर्ड इसी डिवाइस पर रहता है।"
      }
    },
    {
      "chapter": "win",
      "ms": 8000,
      "caption": {
        "en": "The same pieces reach everyone in the same order. The highest score when time runs out wins.",
        "hi": "सबको एक जैसे टुकड़े एक ही क्रम में मिलते हैं। समय खत्म होने पर सबसे ज़्यादा अंक वाला जीतता है।"
      },
      "tap": {
        "sel": ".pk-racers",
        "x": 0.5,
        "y": 0.5
      }
    }
  ]
};
