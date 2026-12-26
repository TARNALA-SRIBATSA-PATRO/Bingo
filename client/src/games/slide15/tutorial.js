// slide15 "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// The moves were worked out by the game's own bot for seed 7.
export default {
  "seed": 7,
  "options": {
    "size": 3,
    "tiles": "numbers",
    "time": 15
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
        "en": "Put the tiles in order, with the gap at the bottom right.",
        "hi": "टाइलों को क्रम में लगाइए, खाली जगह नीचे दाएँ रहे।"
      }
    },
    {
      "chapter": "rule",
      "ms": 8000,
      "caption": {
        "en": "Only a tile in the same row or column as the gap can slide toward it.",
        "hi": "खाली जगह वाली पंक्ति या स्तंभ की टाइल ही उसकी ओर खिसक सकती है।"
      }
    },
    {
      "chapter": "play",
      "ms": 7000,
      "caption": {
        "en": "Tap a tile beside the gap, or swipe it into the gap.",
        "hi": "खाली जगह के पास की टाइल पर टैप कीजिए या उसे स्वाइप कीजिए।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "slide",
            "i": 4
          },
          "at": 1800,
          "tap": {
            "sel": ".sl-tile",
            "label": "^(Tile|टाइल) 2$"
          }
        }
      ]
    },
    {
      "chapter": "play",
      "ms": 8000,
      "caption": {
        "en": "Finish the top row first, then the left column, then the rest.",
        "hi": "पहले ऊपर की पंक्ति, फिर बायाँ स्तंभ, फिर बाकी पूरा कीजिए।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "slide",
            "i": 1
          },
          "at": 1800,
          "tap": {
            "sel": ".sl-tile",
            "label": "^(Tile|टाइल) 8$"
          }
        },
        {
          "by": "you",
          "move": {
            "type": "slide",
            "i": 2
          },
          "at": 3600,
          "tap": {
            "sel": ".sl-tile",
            "label": "^(Tile|टाइल) 5$"
          }
        },
        {
          "by": "asha",
          "move": {
            "type": "slide",
            "i": 4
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
        "en": "The bars show how far everyone is, never their boards. The first to solve wins; at the time limit the most progress wins.",
        "hi": "पट्टियाँ दिखाती हैं कि कौन कितना आगे है, उनका बोर्ड कभी नहीं। पहले हल करने वाला जीतता है, समय खत्म होने पर सबसे आगे वाला।"
      },
      "tap": {
        "sel": ".pk-racers",
        "x": 0.5,
        "y": 0.5
      }
    }
  ]
};
