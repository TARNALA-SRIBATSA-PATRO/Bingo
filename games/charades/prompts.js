// Dumb Charades prompts, written for this game. The film names are invented, not real films.
// Each line: English|हिंदी|mime a bot performs (English)|अभिनय (हिंदी)
const parse = (raw) => raw.split('\n').map((l) => { const [en, hi, mimeEn, mimeHi] = l.split('|'); return { en, hi, mimeEn, mimeHi }; });

export const FILMS = parse(`The Monkey Who Stole the Moon|चांद चुराने वाला बंदर|scratches like a monkey, then tucks something round in the sky under one arm|बंदर की तरह खुजाता है, फिर आसमान से गोल चीज़ उतारकर बगल में दबाता है
Grandmother's Flying Scooter|दादी का उड़ता स्कूटर|walks with a stick, then revs handles and spreads both arms|छड़ी लेकर चलता है, फिर हैंडल घुमाकर बाहें फैलाता है
The Last Samosa|आख़िरी समोसा|draws a triangle, then holds up one finger and grabs|तिकोना बनाता है, एक उंगली दिखाकर झपटता है
A Tiger in the Lift|लिफ़्ट में बाघ|shows claws, presses a button and looks trapped|पंजे दिखाता है, बटन दबाकर फंसा हुआ चेहरा बनाता है
Uncle Ji Goes to Space|अंतरिक्ष चले चाचा जी|twirls a moustache, then floats slowly with a helmet|मूंछें ऐंठता है, फिर हेलमेट पहनकर धीरे धीरे तैरता है
The Umbrella Thief|छाता चोर|opens an umbrella, then tiptoes away with it|छाता खोलता है, फिर दबे पांव लेकर भागता है
Seven Goats and a Clock|सात बकरियां और एक घड़ी|counts seven, makes horns, then draws a clock face|सात गिनता है, सींग बनाता है, फिर घड़ी की सुइयां
The Sleeping Postman|सोता डाकिया|pedals a cycle, hands a letter and snores|साइकिल चलाता है, चिट्ठी देता है और खर्राटे लेता है
Mystery of the Blue Bucket|नीली बाल्टी का रहस्य|carries a heavy bucket, points at the sky colour, looks around with a lens|भारी बाल्टी उठाता है, आसमान की ओर इशारा करके जासूस की तरह झांकता है
My Robot Cooks Khichdi|मेरा रोबोट खिचड़ी बनाता है|moves stiffly while stirring a pot|अकड़कर चलते हुए पतीले में करछी घुमाता है
The King Who Feared Frogs|मेंढक से डरने वाला राजा|puts on a crown, sees a hop and shivers|मुकुट पहनता है, फुदकते को देखकर कांपता है
Rickshaw Race to Jaipur|जयपुर तक रिक्शा दौड़|pedals hard and looks back again and again|ज़ोर से पैडल मारता है और बार बार पीछे देखता है
The Dancing Scarecrow|नाचता बिजूका|stands with stiff arms, then breaks into a jig|बाहें तानकर खड़ा होता है, फिर ठुमके लगाता है
Return of the Lost Slipper|खोई चप्पल की वापसी|hops on one foot and searches under things|एक पैर पर फुदकते हुए चीज़ों के नीचे ढूंढता है
Mangoes on the Roof|छत पर आम|climbs, reaches up and bites something juicy|चढ़ता है, हाथ बढ़ाता है और रसीली चीज़ खाता है
The Silent Drummer|खामोश ढोलकिया|beats an invisible drum with a finger on the lips|होंठ पर उंगली रखकर अदृश्य ढोल बजाता है
Captain Parrot|कप्तान तोता|flaps, then steers a ship wheel with one eye shut|पंख फड़फड़ाता है, एक आंख बंद करके जहाज़ का पहिया घुमाता है
The Giant's Tiny Shoe|दैत्य का नन्हा जूता|stretches tall, then tries to squeeze into a shoe|ऊंचा तनता है, फिर छोटे जूते में पैर ठूंसता है
Night Train to Nowhere|कहीं न जाने वाली रात की ट्रेन|makes a train with arms, sleeps, then shrugs|बाहों से रेल बनाता है, सोता है, फिर कंधे उचकाता है
The Magic Tiffin Box|जादुई टिफ़िन|opens a box, eyes go wide, pulls out more and more|डिब्बा खोलता है, आंखें फैलाकर चीज़ें निकालता ही जाता है
Neighbours and the Noisy Goose|पड़ोसी और शोर वाला हंस|knocks on a wall, then honks with a long neck|दीवार खटखटाता है, लंबी गर्दन करके चिल्लाता है
Kite Over the Palace|महल के ऊपर पतंग|pulls a string, then draws tall domes|डोर खींचता है, फिर ऊंचे गुंबद बनाता है
The Teacher Who Lost the Bell|घंटी खोने वाले मास्टरजी|writes on a board, rings nothing and panics|तख़्ते पर लिखता है, खाली हाथ हिलाकर घबराता है
Jungle Barber|जंगल का नाई|snips scissors at an imaginary mane|कल्पित अयाल पर कैंची चलाता है
The Honest Crow|ईमानदार कौआ|caws, then hands back something shiny|कांव कांव करता है, चमकीली चीज़ लौटाता है
Two Buckets of Rain|दो बाल्टी बारिश|shows two, then catches falling drops|दो दिखाता है, फिर टपकती बूंदें पकड़ता है
The Balloon Seller's Secret|गुब्बारे वाले का राज़|holds strings, floats a little and whispers|धागे पकड़ता है, हल्का सा उठता है और कान में फुसफुसाता है
Ghost in the Sugar Jar|शक्कर के डिब्बे का भूत|sprinkles, opens a jar and jumps back scared|चुटकी छिड़कता है, डिब्बा खोलते ही डरकर पीछे हटता है
Cycle With Three Wheels|तीन पहियों वाली साइकिल|shows three, draws circles and wobbles|तीन दिखाता है, गोले बनाकर डगमगाता है
The Princess Who Fixed the Bridge|पुल जोड़ने वाली राजकुमारी|places a crown, then hammers planks|मुकुट रखती है, फिर तख़्ते ठोकती है`);

export const ACTIONS = parse(`brushing a tiger's teeth|बाघ के दांत साफ़ करना|scrubs very carefully with claws nearby|पंजों से बचते हुए बहुत संभलकर घिसता है
flying a kite|पतंग उड़ाना|tugs a string and looks up|डोर झटकता है और ऊपर देखता है
making round chapatis|गोल रोटी बेलना|rolls, flips and slaps dough|बेलता है, पलटता है और आटा थपथपाता है
catching a bus|बस पकड़ना|runs waving and leaps onto a step|हाथ हिलाकर भागता है और पायदान पर कूदता है
watering plants|पौधों को पानी देना|tilts a can over small leaves|झारी झुकाकर नन्हे पत्तों पर डालता है
tying a turban|पगड़ी बांधना|wraps cloth round and round the head|सिर पर कपड़ा लपेटता ही जाता है
walking on ice|बर्फ़ पर चलना|slides, shivers and grabs the air|फिसलता है, ठिठुरता है और हवा पकड़ता है
taking a selfie|सेल्फ़ी लेना|holds an arm out and poses|हाथ आगे करके पोज़ देता है
milking a cow|गाय दुहना|sits on a low stool and squeezes|छोटे पटरे पर बैठकर हाथ चलाता है
painting a wall|दीवार पोतना|dips and sweeps a big brush|कूची डुबोकर लंबे हाथ मारता है
blowing up a balloon|गुब्बारा फुलाना|puffs cheeks and grows a round shape|गाल फुलाकर गोल आकार बढ़ाता है
looking for lost glasses|खोया चश्मा ढूंढना|pats the head and squints everywhere|सिर टटोलता है और आंखें मिचमिचाता है
eating very hot soup|बहुत गर्म सूप पीना|blows on a spoon and fans the tongue|चम्मच पर फूंकता है और जीभ पर हवा करता है
rowing a boat|नाव खेना|pulls two oars back together|दोनों चप्पू साथ खींचता है
playing gully cricket|गली क्रिकेट खेलना|swings a bat and shields the eyes|बल्ला घुमाता है और आंख पर हाथ रखकर देखता है
feeding pigeons|कबूतरों को दाना देना|scatters grain and nods like a bird|दाना बिखेरता है और गर्दन हिलाता है
climbing a coconut tree|नारियल के पेड़ पर चढ़ना|hugs a trunk and inches up|तने से लिपटकर धीरे धीरे सरकता है
folding laundry|कपड़े तह करना|shakes a cloth and folds corners|कपड़ा झटककर कोने मिलाता है
waking up late|देर से उठना|stretches, sees the clock and jumps|अंगड़ाई लेता है, घड़ी देखकर उछलता है
threading a needle|सुई में धागा डालना|shuts one eye and aims a thread|एक आंख बंद करके धागा साधता है
riding a camel|ऊंट की सवारी|sways high from side to side|ऊंचाई पर दाएं बाएं झूलता है
making a sandcastle|रेत का घर बनाना|pats towers and digs a moat|मीनार थपथपाता है और खाई खोदता है
getting a haircut|बाल कटवाना|sits very still while fingers snip|उंगलियों की कैंची चलते हुए सीधा बैठा रहता है
directing traffic|यातायात संभालना|holds a palm up and blows a whistle|हथेली रोककर सीटी बजाता है`);

export const OBJECTS = parse(`pressure cooker|प्रेशर कुकर|locks a lid, puffs and jumps at a whistle|ढक्कन कसता है, भाप छोड़ता है और सीटी पर चौंकता है
ceiling fan|छत का पंखा|points up and spins the arms|ऊपर इशारा करके बाहें घुमाता है
alarm clock|अलार्म घड़ी|sleeps, shakes wildly, slaps a button|सोता है, ज़ोर से थरथराता है, बटन पर हाथ मारता है
school bag|स्कूल का बस्ता|slings something heavy on both shoulders|दोनों कंधों पर भारी चीज़ लादता है
television remote|टीवी का रिमोट|aims a thumb and keeps clicking|अंगूठे से निशाना साधकर दबाता रहता है
water tank|पानी की टंकी|draws a big drum on the roof and listens to filling|छत पर बड़ा ढोल बनाकर भरने की आवाज़ सुनता है
hammock|झूलने वाला झूला|ties two ends and rocks lying back|दो सिरे बांधकर लेटे हुए झूलता है
binoculars|दूरबीन|circles hands on the eyes and scans|आंखों पर गोले बनाकर दूर तक देखता है
kettle|केतली|bends an arm as a spout and pours|हाथ को टोंटी बनाकर उड़ेलता है
sewing machine|सिलाई मशीन|pedals the feet and feeds cloth|पैर से पैडल चलाकर कपड़ा सरकाता है
watermelon|तरबूज़|hugs a heavy ball, slices it, spits seeds|भारी गोल चीज़ उठाता है, काटकर बीज थूकता है
swing|झूला|holds two ropes and leans back and forth|दो रस्सियां पकड़कर आगे पीछे होता है
mosquito net|मच्छरदानी|slaps an arm, then pulls something over the bed|बांह पर चपत, फिर बिस्तर पर जाली तानता है
suitcase|सूटकेस|zips, sits on it and drags it|चेन लगाता है, ऊपर बैठकर दबाता है और घसीटता है
garden hose|पानी का पाइप|unrolls something long that sprays|लंबी चीज़ खोलता है जो पानी फेंकती है
rolling pin|बेलन|rolls back and forth with both palms|दोनों हथेलियों से आगे पीछे घुमाता है
cuckoo clock|कोयल वाली घड़ी|draws a house, pops out and calls|छोटा घर बनाकर बाहर झांककर कूकता है
lantern|लालटेन|raises a light by a handle in the dark|अंधेरे में हत्था पकड़कर रोशनी उठाता है
weighing scale|तराज़ू|holds two arms level and tips them|दोनों हाथ बराबर करके ऊपर नीचे करता है
paper boat|कागज़ की नाव|folds a sheet and floats it|कागज़ मोड़कर पानी पर छोड़ता है`);

export const BANK = [...FILMS.map((p) => ({ ...p, cat: 'films' })), ...ACTIONS.map((p) => ({ ...p, cat: 'actions' })), ...OBJECTS.map((p) => ({ ...p, cat: 'things' }))];
