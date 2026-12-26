// kakuro "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// The moves were worked out by the game's own bot for seed 7.
export default {
  "seed": 7,
  "options": {
    "difficulty": "easy",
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
        "en": "Fill every white cell with a digit from 1 to 9.",
        "hi": "हर सफ़ेद खाने में 1 से 9 तक का अंक भरिए।"
      }
    },
    {
      "chapter": "rule",
      "ms": 8000,
      "caption": {
        "en": "Each run of cells must add up to its clue, with no digit used twice in the run.",
        "hi": "हर लाइन का जोड़ उसके संकेत के बराबर हो, और कोई अंक दोहराया न जाए।"
      }
    },
    {
      "chapter": "play",
      "ms": 7000,
      "caption": {
        "en": "Tap a cell, then tap a digit on the pad.",
        "hi": "खाना चुनिए, फिर नीचे से अंक दबाइए।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "set",
            "i": 11,
            "d": 1
          },
          "at": 1800
        }
      ]
    },
    {
      "chapter": "play",
      "ms": 8000,
      "caption": {
        "en": "Runs with few possible digit sets are the best place to start. Use notes for the rest.",
        "hi": "जिन लाइनों के जोड़ के विकल्प कम हों, वहीं से शुरू कीजिए। बाकी के लिए नोट्स लिखिए।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "set",
            "i": 16,
            "d": 5
          },
          "at": 1800
        },
        {
          "by": "you",
          "move": {
            "type": "set",
            "i": 7,
            "d": 7
          },
          "at": 3600
        },
        {
          "by": "asha",
          "move": {
            "type": "set",
            "i": 11,
            "d": 1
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
