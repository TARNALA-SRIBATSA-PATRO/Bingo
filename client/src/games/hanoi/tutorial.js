// hanoi "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// The moves were worked out by the game's own bot for seed 7.
export default {
  "seed": 7,
  "options": {
    "discs": 3,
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
        "en": "Move the whole tower from the left peg to the right peg.",
        "hi": "पूरा टावर बाईं खूँटी से दाईं खूँटी पर ले जाइए।"
      }
    },
    {
      "chapter": "rule",
      "ms": 8000,
      "caption": {
        "en": "Move one top disc at a time, and never put a disc on a smaller one.",
        "hi": "एक बार में ऊपर की एक चकती चलिए, और बड़ी चकती को छोटी पर कभी मत रखिए।"
      }
    },
    {
      "chapter": "play",
      "ms": 7000,
      "caption": {
        "en": "Tap a peg and then another, or drag the disc. The smallest disc goes to the right peg first.",
        "hi": "एक खूँटी पर और फिर दूसरी पर टैप कीजिए, या चकती खींचिए। सबसे छोटी चकती पहले दाईं खूँटी पर जाती है।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "move",
            "from": 0,
            "to": 2
          },
          "at": 1800,
          "tap": {
            "sel": ".hn-peg",
            "i": 2
          }
        }
      ]
    },
    {
      "chapter": "play",
      "ms": 8000,
      "caption": {
        "en": "Keep going. With 3 discs, 7 moves are enough.",
        "hi": "चलते रहिए। 3 चकतियों के लिए 7 चालें काफ़ी हैं।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "move",
            "from": 0,
            "to": 1
          },
          "at": 1800,
          "tap": {
            "sel": ".hn-peg",
            "i": 1
          }
        },
        {
          "by": "you",
          "move": {
            "type": "move",
            "from": 2,
            "to": 1
          },
          "at": 3600,
          "tap": {
            "sel": ".hn-peg",
            "i": 1
          }
        },
        {
          "by": "asha",
          "move": {
            "type": "move",
            "from": 0,
            "to": 2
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
