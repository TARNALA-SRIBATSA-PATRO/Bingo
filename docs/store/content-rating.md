# Content rating (IARC) and Data safety answers

Based on the code as of 26 December 2026. Re-check before each release that changes data, chat or content.

## IARC questionnaire

| Question | Answer |
|---|---|
| Category | Game |
| Violence, blood, fear | No realistic violence. Village Mystery describes players being eliminated in text; answer mild/fantasy if asked |
| Sexuality or nudity | No |
| Profanity or crude humour | No in app content. User chat and names can contain it; a filter masks many words |
| Drugs, alcohol, tobacco | No |
| Gambling with real money | No |
| Simulated gambling | No. Card and number games have no bets, chips or wagers. Confirm if any stake mechanic is ever added |
| Users can interact or exchange content | Yes: room chat, private messages within a room, names, typed game text (drawings, guesses, custom prompts), push-to-talk voice (Bingo rooms), public rooms, quick match with strangers |
| Shares user location | No |
| Shares personal info with other users | Display name only. Voice can expose IP address to peers |
| Digital purchases | No |
| Ads | No |
| Unrestricted web access | No |

Expected result: a low age rating with the "Users interact" notice. The final rating is set by the questionnaire.

## Target audience

Choose 13 and above (13-15, 16-17, 18+). Do not include under-13: that brings the app under Play Families rules, which this chat and voice setup does not meet. Avoid child-directed art or wording in the listing.

## Data safety form

- Data collected: yes. Data sold: no. Shared: no (hosting, database, push and font/voice services act as service providers; confirm against Play's definitions).
- Encrypted in transit: yes, provided `{{DOMAIN}}` is HTTPS only.
- Users can request deletion: yes, by email or in-app Support. A deletion URL can point to `https://{{DOMAIN}}/legal`.
- Account creation: none.

| Data type (Play name) | Collected | Required or optional | Purpose |
|---|---|---|---|
| Name (display name; may be a nickname) | Yes | Required for rooms | App functionality |
| User IDs / Device or other IDs (random install ids) | Yes | Required | App functionality, analytics, fraud prevention |
| Other in-app messages (chat) | Processed live, not stored; report excerpts stored | Optional | App functionality, safety |
| Other user-generated content (support messages, drawings, custom prompts) | Yes | Optional | App functionality |
| Email address | Only if typed in the support reply field | Optional | Developer communications |
| Voice or sound recordings | Not recorded or received by the server (peer to peer). Declare as not collected | Optional | - |
| App interactions (visits, games, funnel counts) | Yes | Required | Analytics |
| Crash logs / Diagnostics | Yes | Required | App functionality |
| Device notification address (push subscription) | Yes, declare under Device or other IDs | Optional | Developer communications |
| Location, contacts, photos, files, financial, health | No | - | - |

## What must stay true

1. Truth or Dare default stays `family`; built-in prompts in every mode stay safe for all ages (no romance, bodies, drink, risk). The custom-prompt filter (`games/partykit/text.js`, `isUnsafe`) stays on. Same care for Would You Rather, Dumb Charades and Secret Words lists.
2. Chat stays filtered and not stored. If history is ever saved, update the policy and this form.
3. No money, purchases, ads, bets or prizes without redoing both forms.
4. No new SDKs, location or contacts access without redoing the Data safety form.
5. Reporting works wherever users can communicate. Today the in-room report button exists only in Bingo; other games with chat have none, and there is no per-user block. Play's user-generated content policy expects in-app reporting and blocking. Fix before submission.
6. Quick match computer players shown with ordinary names must stay disclosed (listing, policy, help), or be labelled in the game, which is safer under Play's deceptive behaviour rules.
