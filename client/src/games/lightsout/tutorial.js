// lightsout "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// The moves were worked out by the game's own bot for seed 7.
export default {
  "seed": 7,
  "options": {
    "difficulty": "easy",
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
        "en": "Switch off every lamp on the board.",
        "hi": "बोर्ड की सारी बत्तियाँ बुझाइए।"
      }
    },
    {
      "chapter": "rule",
      "ms": 8000,
      "caption": {
        "en": "Pressing a lamp flips it and the lamps above, below and beside it.",
        "hi": "बत्ती दबाने पर वह और उसके ऊपर, नीचे और बगल की बत्तियाँ पलट जाती हैं।"
      }
    },
    {
      "chapter": "play",
      "ms": 7000,
      "caption": {
        "en": "Press a lamp and watch the cross of lamps change.",
        "hi": "एक बत्ती दबाइए और देखिए कि आसपास की बत्तियाँ कैसे बदलती हैं।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "press",
            "i": 4
          },
          "at": 1800,
          "tap": {
            "sel": ".lo-lamp",
            "i": 4
          }
        }
      ]
    },
    {
      "chapter": "play",
      "ms": 8000,
      "caption": {
        "en": "The order of presses does not matter. The target tells the fewest presses needed.",
        "hi": "दबाने का क्रम मायने नहीं रखता। लक्ष्य बताता है कि कम से कम कितनी बार दबाना है।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "press",
            "i": 7
          },
          "at": 1800,
          "tap": {
            "sel": ".lo-lamp",
            "i": 7
          }
        },
        {
          "by": "you",
          "move": {
            "type": "press",
            "i": 17
          },
          "at": 3600,
          "tap": {
            "sel": ".lo-lamp",
            "i": 17
          }
        },
        {
          "by": "asha",
          "move": {
            "type": "press",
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
