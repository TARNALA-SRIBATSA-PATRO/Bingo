// Tambola: names, rules and every player-visible string (en + hi). Caller lines are in calls.js.
export default {
  id: 'tambola',
  shell: { players: false, turnLine: false, timer: false },
  name: { en: 'Tambola', hi: 'तंबोला' },
  tagline: {
    en: 'Mark your ticket as the numbers are called and claim the prizes first.',
    hi: 'बोले गए नंबर अपने टिकट पर काटें और सबसे पहले इनाम का दावा करें।',
  },
  accent: 'var(--brass)',
  players: { min: 2, max: 50 },
  rules: {
    en: [
      'Every player gets one or two tickets. A ticket has 3 rows and 9 columns, with 5 numbers in each row.',
      'The caller draws numbers from 1 to 90, one at a time. Tap a called number on your ticket to mark it, or turn auto mark on.',
      'Prizes: Early Five (any 5 numbers of one ticket), Top, Middle and Bottom line, Corners (first and last number of the top and bottom rows) and Full House.',
      'Claim a prize as soon as your ticket has it. Claims are checked against the numbers called, not your marks.',
      'The first true claim wins the prize. Claims made before the next number is drawn share it.',
      'A false claim is a bogey: you cannot claim again until 3 more numbers are called.',
      'Early Five and Corners give 10 points, each line 15 and Full House 40. The game ends after Full House. Most points wins.',
    ],
    hi: [
      'हर खिलाड़ी को एक या दो टिकट मिलते हैं। टिकट में 3 पंक्तियाँ और 9 खाने होते हैं, और हर पंक्ति में 5 नंबर।',
      'बोलने वाला 1 से 90 तक के नंबर एक-एक करके निकालता है। अपने टिकट पर बोले गए नंबर को छूकर काटें, या अपने आप काटना चालू करें।',
      'इनाम: पहले पाँच (एक टिकट के कोई भी 5 नंबर), ऊपर, बीच और नीचे की लाइन, चार कोने (ऊपर और नीचे की पंक्ति का पहला और आखिरी नंबर) और फुल हाउस।',
      'टिकट पर इनाम पूरा होते ही दावा करें। दावा आपके निशानों से नहीं, बोले गए नंबरों से जाँचा जाता है।',
      'पहला सही दावा इनाम जीतता है। अगला नंबर निकलने से पहले किए गए दावे इनाम बाँट लेते हैं।',
      'गलत दावा बोगी कहलाता है: अगले 3 नंबर बोले जाने तक आप दावा नहीं कर सकते।',
      'पहले पाँच और चार कोने के 10 अंक, हर लाइन के 15 और फुल हाउस के 40। फुल हाउस के बाद खेल खत्म होता है। सबसे ज़्यादा अंक वाला जीतता है।',
    ],
  },
  options: {
    tickets: {
      label: { en: 'Tickets each', hi: 'हर खिलाड़ी के टिकट' },
      values: { 1: { en: 'One', hi: 'एक' }, 2: { en: 'Two', hi: 'दो' } },
    },
    pace: {
      label: { en: 'Caller speed', hi: 'बोलने की रफ़्तार' },
      values: { slow: { en: 'Slow', hi: 'धीमी' }, normal: { en: 'Normal', hi: 'सामान्य' }, fast: { en: 'Fast', hi: 'तेज़' } },
    },
    autoMark: {
      label: { en: 'Auto mark', hi: 'अपने आप काटना' },
      values: { off: { en: 'Off', hi: 'बंद' }, on: { en: 'On', hi: 'चालू' } },
    },
    calls: {
      label: { en: 'Caller', hi: 'बोलने का तरीका' },
      values: { names: { en: 'With calling names', hi: 'मज़ेदार बोलियों के साथ' }, plain: { en: 'Numbers only', hi: 'सिर्फ़ नंबर' } },
    },
  },
  errors: {
    'game-over': { en: 'This game has ended.', hi: 'यह खेल खत्म हो चुका है।' },
    'not-a-player': { en: 'You are watching this game.', hi: 'आप यह खेल देख रहे हैं।' },
    'bad-move': { en: 'That move could not be read.', hi: 'यह चाल समझ नहीं आई।' },
    'auto-marking': { en: 'Numbers are marked for you in this game.', hi: 'इस खेल में नंबर अपने आप कटते हैं।' },
    'not-on-ticket': { en: 'That number is not on your ticket.', hi: 'यह नंबर आपके टिकट पर नहीं है।' },
    'not-called': { en: 'That number has not been called.', hi: 'यह नंबर अभी बोला नहीं गया।' },
    'not-started': { en: 'Wait for the first number.', hi: 'पहले नंबर का इंतज़ार करें।' },
    'prize-gone': { en: 'That prize has been taken.', hi: 'यह इनाम जा चुका है।' },
    'already-claimed': { en: 'You already have that prize.', hi: 'यह इनाम आपके पास पहले से है।' },
    blocked: { en: 'Wait a few numbers before claiming again.', hi: 'अगला दावा करने से पहले कुछ नंबर रुकें।' },
  },
  text: {
    early5: { en: 'Early Five', hi: 'पहले पाँच' },
    top: { en: 'Top line', hi: 'ऊपर की लाइन' },
    middle: { en: 'Middle line', hi: 'बीच की लाइन' },
    bottom: { en: 'Bottom line', hi: 'नीचे की लाइन' },
    corners: { en: 'Corners', hi: 'चार कोने' },
    full: { en: 'Full House', hi: 'फुल हाउस' },
    ready: { en: 'Get ready', hi: 'तैयार हो जाइए' },
    lastCall: { en: 'Last chance to claim', hi: 'दावे का आखिरी मौका' },
    next: { en: 'Next in {n}', hi: 'अगला {n} में' },
    ticket: { en: 'Ticket {n}', hi: 'टिकट {n}' },
    housie: { en: 'Housie', hi: 'हाउज़ी' },
    board: { en: 'Board', hi: 'बोर्ड' },
    boardTitle: { en: 'Numbers called: {n} of 90', hi: 'बोले गए नंबर: 90 में से {n}' },
    close: { en: 'Close', hi: 'बंद करें' },
    scores: { en: 'Points', hi: 'अंक' },
    you: { en: 'You', hi: 'आप' },
    won: { en: '{name}: {prize}', hi: '{name}: {prize}' },
    bogey: { en: 'Bogey by {name}: {prize}', hi: '{name} की बोगी: {prize}' },
    wait: { en: 'Wait {n}', hi: '{n} रुकें' },
    points: { en: '{n} pts', hi: '{n} अंक' },
    notYet: { en: '{n} has not been called', hi: '{n} अभी बोला नहीं गया' },
    players: { en: '{n} players', hi: '{n} खिलाड़ी' },
    number: { en: 'Number {n}', hi: 'नंबर {n}' },
    marked: { en: 'marked', hi: 'कटा हुआ' },
    autoNote: { en: 'Auto mark is on', hi: 'अपने आप काटना चालू है' },
    none: { en: 'No numbers yet', hi: 'अभी कोई नंबर नहीं' },
    noPrize: { en: 'No prize', hi: 'कोई इनाम नहीं' },
    falseClaims: { en: 'False claims {n}', hi: 'गलत दावे {n}' },
    claimReady: { en: 'You can claim {prize}', hi: 'आप {prize} का दावा कर सकते हैं' },
    voiceOn: { en: 'Caller voice on', hi: 'कॉलर की आवाज़ चालू' },
    voiceOff: { en: 'Caller voice off', hi: 'कॉलर की आवाज़ बंद' },
  },
  // End screen breakdown under each name (pages/GameRoom.jsx calls meta.resultDetail).
  resultDetail(view, id, lang) {
    if (!view?.prizes) return '';
    const t = (k) => this.text[k]?.[lang] || this.text[k]?.en || '';
    const won = Object.keys(view.prizes).filter((k) => view.prizes[k].winners.includes(id)).map(t);
    const bog = (view.players || []).find((p) => p.id === id)?.bogeys || 0;
    const parts = [won.length ? won.join(', ') : t('noPrize')];
    if (bog) parts.push(t('falseClaims').replace('{n}', String(bog)));
    return parts.join(' · ');
  },
};
