// Would You Rather prompts written for this game. Each line: A|B|क|ख|lean, and an optional |teen
// for a prompt left out while the room is family-safe (partykit/rating.js).
// lean is 1 to 9, how strongly we expect a room to prefer the first choice (5 is even). It is a
// hand-written guess, used only by bots.
const RAW = `be able to fly|be able to turn invisible|उड़ सकें|अदृश्य हो सकें|7
talk to animals|speak every human language|जानवरों से बात करें|दुनिया की हर भाषा बोलें|4
live by the sea|live in the mountains|समुद्र किनारे रहें|पहाड़ों में रहें|4
have a pet dragon|have a pet unicorn|पालतू ड्रैगन हो|पालतू एक सींग वाला घोड़ा हो|7
always be a little early|always be a little late|हमेशा थोड़ा पहले पहुंचें|हमेशा थोड़ा देर से पहुंचें|9
give up sweets for a year|give up fried snacks for a year|साल भर मिठाई छोड़ें|साल भर तला नाश्ता छोड़ें|5
have summer all year|have winter all year|साल भर गर्मी रहे|साल भर सर्दी रहे|2
watch only comedies|watch only adventures|सिर्फ़ हंसी वाली फ़िल्में देखें|सिर्फ़ रोमांच वाली फ़िल्में देखें|5
visit the past|visit the future|बीते समय में जाएं|आने वाले समय में जाएं|4
be a great singer|be a great dancer|बढ़िया गायक बनें|बढ़िया नर्तक बनें|6
have breakfast for dinner|have dinner for breakfast|रात में नाश्ता करें|सुबह रात का खाना खाएं|8
read minds|see one day ahead|मन पढ़ सकें|एक दिन आगे देख सकें|4
live in a treehouse|live on a houseboat|पेड़ पर बने घर में रहें|हाउसबोट में रहें|5
have no homework or office work|have no alarm clocks|गृहकार्य या दफ़्तर का काम न हो|अलार्म घड़ी न हो|6
play cricket with legends|play chess with a grandmaster|दिग्गजों के साथ क्रिकेट खेलें|किसी महारथी के साथ शतरंज खेलें|8
eat only mangoes all summer|eat only ice cream all summer|पूरी गर्मी सिर्फ़ आम खाएं|पूरी गर्मी सिर्फ़ आइसक्रीम खाएं|6
travel by train|travel by aeroplane|रेल से सफ़र करें|हवाई जहाज़ से सफ़र करें|5
be the funniest person in the room|be the cleverest person in the room|महफ़िल में सबसे मज़ेदार हों|महफ़िल में सबसे समझदार हों|4
have a robot that cooks|have a robot that cleans|खाना पकाने वाला रोबोट हो|सफ़ाई करने वाला रोबोट हो|4
explore deep oceans|explore outer space|गहरे समुद्र को खंगालें|अंतरिक्ष को खंगालें|3
have rain every evening|have sunshine every evening|हर शाम बारिश हो|हर शाम धूप हो|6
be able to pause time|be able to rewind one minute|समय रोक सकें|एक मिनट पीछे ले जा सकें|7
live in a big city|live in a quiet village|बड़े शहर में रहें|शांत गांव में रहें|5
always have to sing your words|always have to whisper|हर बात गाकर कहें|हर बात फुसफुसाकर कहें|5
have a garden on your roof|have a swimming pool|छत पर बगीचा हो|तैरने का तालाब हो|4
meet your favourite author|meet your favourite player|पसंदीदा लेखक से मिलें|पसंदीदा खिलाड़ी से मिलें|3
lose your phone for a week|lose your television for a month|हफ़्ते भर फ़ोन न हो|महीने भर टीवी न हो|2|teen
be a chef|be a pilot|रसोइया बनें|पायलट बनें|4
win a trophy alone|win a trophy with your team|अकेले ट्रॉफ़ी जीतें|टीम के साथ ट्रॉफ़ी जीतें|2
only walk backwards|only hop|सिर्फ़ उलटे चलें|सिर्फ़ फुदकें|5
have hair that changes colour|have eyes that glow in the dark|रंग बदलने वाले बाल हों|अंधेरे में चमकने वाली आंखें हों|6
celebrate Diwali twice a year|celebrate Holi twice a year|साल में दो बार दिवाली मनाएं|साल में दो बार होली मनाएं|6
have a very long nap|have a very long walk|लंबी झपकी लें|लंबी सैर करें|7
drink only tea|drink only lassi|सिर्फ़ चाय पिएं|सिर्फ़ लस्सी पिएं|5
be tiny for a day|be giant for a day|एक दिन नन्हे हो जाएं|एक दिन विशाल हो जाएं|3
work early in the morning|work late at night|सुबह जल्दी काम करें|देर रात काम करें|5|teen
know how to fix anything|know how to cook anything|कोई भी चीज़ ठीक करना जानें|कोई भी पकवान बनाना जानें|5
have a talking parrot|have a dancing monkey|बोलने वाला तोता हो|नाचने वाला बंदर हो|8
go to a fair|go to a museum|मेले में जाएं|संग्रहालय जाएं|7
get a surprise gift|choose your own gift|अचानक तोहफ़ा मिले|अपना तोहफ़ा खुद चुनें|5
have an extra day every week|have an extra hour every day|हर हफ़्ते एक दिन और मिले|हर दिन एक घंटा और मिले|7
remember every dream|choose every dream|हर सपना याद रहे|हर सपना खुद चुनें|3
be a famous painter|be a famous inventor|मशहूर चित्रकार बनें|मशहूर आविष्कारक बनें|3
ride an elephant|ride a camel|हाथी की सवारी करें|ऊंट की सवारी करें|6
live without music|live without films|संगीत के बिना रहें|फ़िल्मों के बिना रहें|2
have a house full of books|have a house full of games|किताबों से भरा घर हो|खेलों से भरा घर हो|4
always tell jokes that work|always win at board games|हर चुटकुले पर हंसी मिले|हर पासे वाले खेल में जीतें|5
spend a day in a jungle|spend a day on a snowy peak|एक दिन जंगल में बिताएं|एक दिन बर्फ़ीली चोटी पर बिताएं|5
have a tail|have wings that cannot fly|पूंछ हो|ऐसे पंख हों जो उड़ न सकें|2
taste every dish in India|see every monument in India|भारत का हर व्यंजन चखें|भारत का हर स्मारक देखें|6
be able to breathe underwater|be able to never feel cold|पानी के भीतर सांस ले सकें|कभी ठंड न लगे|7
plan the whole trip|leave the trip to chance|पूरी यात्रा पहले से तय करें|यात्रा किस्मत पर छोड़ें|7
work from home|work from a park|घर से काम करें|पार्क से काम करें|6|teen
have a magic pencil|have a magic schoolbag|जादुई पेंसिल हो|जादुई बस्ता हो|5
grow your own vegetables|bake your own bread|अपनी सब्ज़ी खुद उगाएं|अपनी रोटी खुद सेंकें|6
listen to stories|tell stories|कहानियां सुनें|कहानियां सुनाएं|6
win at every race|win at every quiz|हर दौड़ जीतें|हर प्रश्नोत्तरी जीतें|3
have pizza shaped like a paratha|have a paratha shaped like a pizza|पराठे के आकार का पिज़्ज़ा खाएं|पिज़्ज़ा के आकार का पराठा खाएं|4
build a sandcastle|build a snowman|रेत का महल बनाएं|बर्फ़ का पुतला बनाएं|4
have a slide instead of stairs|have a swing instead of chairs|सीढ़ी की जगह फिसलपट्टी हो|कुर्सी की जगह झूला हो|7
never need to sleep|never need to do chores|कभी सोना न पड़े|कभी घर का काम न करना पड़े|3
have one best friend|have many good friends|एक पक्का दोस्त हो|कई अच्छे दोस्त हों|5`;

export const PROMPTS = RAW.split('\n').map((l) => {
  const [aEn, bEn, aHi, bHi, lean, rating] = l.split('|');
  return { en: [aEn, bEn], hi: [aHi, bHi], lean: Number(lean), ...(rating ? { rating } : {}) };
});
