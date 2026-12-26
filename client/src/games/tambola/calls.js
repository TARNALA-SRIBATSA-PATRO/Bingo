// The caller's lines. Original wording; numbers without a line of their own are read digit by digit.
const EN = {
  1: 'First one out of the bag', 2: 'A pair of shoes', 3: 'Three wheels on the auto', 4: 'Four legs of the cot',
  5: 'A full high five', 7: 'Seven colours in the sky', 8: 'Round and round twice', 9: 'Nine nights of dance',
  10: 'All ten fingers', 11: 'Two straight sticks', 12: 'A dozen bananas', 13: 'Lucky for someone',
  16: 'Sweet sixteen', 18: 'Old enough to vote', 21: 'Shagun envelope', 22: 'Two little ducks',
  25: 'Silver jubilee', 30: 'A month of days', 33: 'Twin bangles', 36: 'Back to back',
  40: 'Forty winks', 44: 'Two chairs in a row', 45: 'Halfway through the board', 50: 'Golden half century',
  55: 'Two hands of five', 60: 'One whole minute', 66: 'Twin scoops', 69: 'Upside down, same again',
  75: 'Diamond jubilee', 77: 'Two walking sticks', 80: 'Eight and nothing', 88: 'Two fat laddoos',
  89: 'One short of the end', 90: 'Top of the bag',
};
const HI = {
  1: 'थैली से पहला', 2: 'जूतों की जोड़ी', 3: 'ऑटो के तीन पहिये', 4: 'खाट के चार पाए',
  5: 'हाथ की पाँच उँगलियाँ', 7: 'इंद्रधनुष के सात रंग', 8: 'दो गोल चक्कर', 9: 'नवरात्रि की नौ रातें',
  10: 'दसों उँगलियाँ', 11: 'दो सीधी लाठियाँ', 12: 'एक दर्जन केले', 13: 'किसी का भाग्यशाली अंक',
  16: 'सोलह सिंगार', 18: 'वोट देने की उम्र', 21: 'शगुन का लिफ़ाफ़ा', 22: 'दो नन्ही बत्तखें',
  25: 'रजत जयंती', 30: 'महीने भर के दिन', 33: 'चूड़ियों की जोड़ी', 36: 'छत्तीस का आँकड़ा',
  40: 'चालीसा पूरा', 44: 'दो कुर्सियाँ साथ-साथ', 45: 'आधा बोर्ड पार', 50: 'आधा सैकड़ा',
  55: 'दो हाथ, पाँच-पाँच', 60: 'पूरा एक मिनट', 66: 'दो गोले कुल्फ़ी के', 69: 'उल्टा भी वही',
  75: 'हीरक जयंती', 77: 'बुज़ुर्ग की दो लाठियाँ', 80: 'आठ और शून्य', 88: 'दो मोटे लड्डू',
  89: 'आखिरी से एक पहले', 90: 'थैली का सबसे बड़ा',
};
const DIGITS = {
  en: ['oh', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'],
  hi: ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ'],
};

export function callLine(n, lang, style) {
  const l = lang === 'hi' ? 'hi' : 'en';
  const digits = DIGITS[l];
  if (n < 10) {
    const plain = l === 'hi' ? `अकेला नंबर ${n}` : `On its own, number ${n}`;
    return style === 'plain' ? plain : `${(l === 'hi' ? HI : EN)[n] || plain}, ${n}`;
  }
  const spoken = `${digits[Math.floor(n / 10)]} ${l === 'hi' ? '' : 'and '}${digits[n % 10]}`;
  const text = spoken.charAt(0).toUpperCase() + spoken.slice(1);
  if (style === 'plain') return `${text}, ${n}`;
  return `${(l === 'hi' ? HI : EN)[n] || text}, ${n}`;
}
