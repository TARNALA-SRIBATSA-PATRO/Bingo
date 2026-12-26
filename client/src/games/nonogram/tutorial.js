// nonogram "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// The moves were worked out by the game's own bot for seed 7.
export default {
  "seed": 7,
  "options": {
    "size": 5,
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
        "en": "Find the hidden picture by filling the right cells.",
        "hi": "सही खाने भरकर छिपा चित्र ढूँढिए।"
      }
    },
    {
      "chapter": "rule",
      "ms": 8000,
      "caption": {
        "en": "The numbers are the lengths of the filled runs in that row or column, in order.",
        "hi": "अंक बताते हैं कि उस पंक्ति या स्तंभ में भरे टुकड़े कितने लंबे हैं, क्रम से।"
      }
    },
    {
      "chapter": "play",
      "ms": 7000,
      "caption": {
        "en": "Drag along a row or column to fill a whole run at once.",
        "hi": "पूरा टुकड़ा एक साथ भरने के लिए पंक्ति या स्तंभ में उँगली खींचिए।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "paint",
            "cells": [
              0,
              1
            ],
            "v": 1
          },
          "at": 1800,
          "tap": {
            "sel": ".ng-cell",
            "i": 0,
            "to": {
              "sel": ".ng-cell",
              "i": 1
            }
          }
        }
      ]
    },
    {
      "chapter": "play",
      "ms": 8000,
      "caption": {
        "en": "Cross the cells you know are empty. A clue fades once its line matches.",
        "hi": "जो खाने पक्के खाली हैं उन पर क्रॉस लगाइए। लाइन मिलते ही अंक हल्के हो जाते हैं।"
      },
      "moves": [
        {
          "by": "you",
          "move": {
            "type": "paint",
            "cells": [
              3,
              4
            ],
            "v": 1
          },
          "at": 1800,
          "tap": {
            "sel": ".ng-cell",
            "i": 3,
            "to": {
              "sel": ".ng-cell",
              "i": 4
            }
          }
        },
        {
          "by": "you",
          "move": {
            "type": "paint",
            "cells": [
              5,
              6,
              7
            ],
            "v": 1
          },
          "at": 3600,
          "tap": {
            "sel": ".ng-cell",
            "i": 5,
            "to": {
              "sel": ".ng-cell",
              "i": 7
            }
          }
        },
        {
          "by": "asha",
          "move": {
            "type": "paint",
            "cells": [
              0,
              1
            ],
            "v": 1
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
