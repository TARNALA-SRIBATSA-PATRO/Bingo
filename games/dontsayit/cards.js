// The Don't Say It card bank, written for this game. Each line:
// word|शब्द|roman spellings|listed English words|listed Hindi words|English clues for bots|Hindi clues
// A clue line never uses the word or a listed word (the test checks every one).
const RAW = `elephant|हाथी|haathi hathi|animal trunk big ears ivory|जानवर सूंड बड़ा कान दांत|a heavy grey giant of the forest;it sprays itself with its long nose|जंगल का भारी भरकम सलेटी जीव;अपनी लंबी नाक से पानी उड़ाता है
lion|शेर|sher|roar mane king jungle wild|दहाड़ अयाल राजा जंगल|a golden hunter that lives in a pride;cubs learn hunting from it|झुंड में रहने वाला सुनहरा शिकारी;इसकी गर्दन पर घने बाल होते हैं
monkey|बंदर|bandar|banana tree tail jump climb|केला पेड़ पूंछ कूद|a mischievous creature that swings from branches;it may snatch your snack|डालियों पर झूलने वाला शरारती जीव;हाथ से खाना छीन लेता है
camel|ऊंट|oont unt|desert hump sand ship ride|रेगिस्तान कूबड़ रेत जहाज़ सवारी|it can walk for days without water;it carries travellers across dunes|कई दिन बिना पानी चलता है;टीलों पर मुसाफ़िरों को ढोता है
peacock|मोर|mor|bird dance feather national rain|पक्षी नाच पंख राष्ट्रीय बारिश|it spreads a huge blue and green fan;it calls loudly before the monsoon|नीले हरे रंगों का झालरदार घेरा खोलता है;मानसून आते ही ज़ोर से पुकारता है
cow|गाय|gaay gay|milk animal horns calf grass|दूध जानवर सींग बछड़ा घास|a gentle farm creature that says moo;it chews all day in the shed|गाँव में रंभाने वाला शांत पशु;दिन भर जुगाली करता है
dog|कुत्ता|kutta|bark pet tail puppy loyal|भौंक पालतू पूंछ पिल्ला वफ़ादार|a furry friend that guards the gate;it fetches when you throw|फाटक की रखवाली करने वाला रोएँदार दोस्त;फेंकी चीज़ वापस लाता है
cat|बिल्ली|billi|meow mouse whiskers kitten pet|म्याऊं चूहा मूंछ पालतू दूध|it purrs when stroked;it lands on its feet|सहलाने पर घुरघुराती आवाज़ करती है;ऊँचाई से भी पैरों पर उतरती है
snake|सांप|saanp sanp|poison bite crawl hiss long|ज़हर डस रेंग लंबा फन|it moves without legs and sheds its skin;a charmer plays a pipe for it|बिना पैरों के चलता है और केंचुली बदलता है;सपेरा इसके आगे बीन बजाता है
frog|मेंढक|mendhak|jump green pond croak water|कूद हरा तालाब टर्र पानी|it starts life as a tadpole;it sings at night after showers|बचपन में पूंछ वाला छोटा जीव होता है;बरसात की रात में गाता है
butterfly|तितली|titli|wings flower colour fly insect|पंख फूल रंग उड़ कीड़ा|once a caterpillar, now a beauty;children chase it in gardens|पहले इल्ली थी अब सुंदर है;बगीचे में बच्चे इसके पीछे भागते हैं
honey bee|मधुमक्खी|madhumakkhi|sting hive buzz sweet insect|डंक छत्ता भिनभिन मीठा कीड़ा|a tiny worker that makes golden syrup;it visits blossoms all morning|सुनहरा रस बनाने वाली नन्ही मज़दूर;सुबह भर कलियों पर घूमती है
mango|आम|aam|fruit summer yellow king sweet|फल गर्मी पीला राजा मीठा|people make pickle and aamras from it;its stone is huge|इससे अचार और शेक बनते हैं;इसकी गुठली बड़ी होती है
banana|केला|kela|fruit yellow monkey peel bunch|फल पीला बंदर छिलका गुच्छा|you slip on its skin in cartoons;it grows curved in large hands|कार्टून में लोग इस पर फिसलते हैं;टेढ़ा होता है और दर्जन में बिकता है
coconut|नारियल|nariyal|tree water hard palm shell|पेड़ पानी सख्त खोल चटनी|you crack it before a new beginning;a straw goes into the green one|नया काम शुरू करने से पहले फोड़ते हैं;हरे वाले में स्ट्रॉ डालते हैं
tomato|टमाटर|tamatar|red vegetable sauce salad soup|लाल सब्ज़ी चटनी सलाद सूप|ketchup comes from it;a soft juicy round thing in gravy|सॉस इसी से बनती है;तड़के में पड़ने वाली रसीली गोल चीज़
onion|प्याज़|pyaaz pyaz|cry cut layers vegetable smell|रो काट परत सब्ज़ी गंध|chefs shed tears while chopping it;it has many skins|बारीक करते वक्त आंखें भर आती हैं;इसके कई छिलके होते हैं
potato|आलू|aloo alu|vegetable chips fries samosa mash|सब्ज़ी चिप्स समोसा पराठा ज़मीन|it grows underground and goes into almost every curry;thin slices of it become crisps|मिट्टी के नीचे उगता है और हर तरकारी में चलता है;इसके पतले टुकड़े तलकर कुरकुरे बनाते हैं
chilli|मिर्च|mirch mirchi|hot spicy red green burn|तीखा लाल हरी जलन मसाला|one bite and you run for water;it makes food fiery|एक कौर और आप पानी ढूँढते हैं;इससे जीभ झनझना उठती है
rice|चावल|chawal chaval|white grain cook field biryani|सफ़ेद अनाज पका खेत बिरयानी|paddy farmers grow it in flooded plots;it goes with dal|धान से निकलता है;दाल के साथ परोसा जाता है
bread|रोटी|roti chapati|wheat flour round tawa eat|गेहूं आटा गोल तवा खा|a flat circle puffs up on the pan;rolled thin with a pin at dinner|गर्म लोहे पर फूलने वाली पतली चीज़;बेलन से बेलकर सेंकते हैं
ice cream|आइसक्रीम|icecream ice-cream|cold sweet cone cup melt|ठंडा मीठा कोन कप पिघल|a frozen treat in many flavours;lick it fast on a hot day|जमी हुई मलाईदार दावत;गर्मी में जल्दी चाटना पड़ता है
cake|केक|keik|birthday sweet candle bake cream|जन्मदिन मीठा मोमबत्ती क्रीम सेंक|you slice it while friends sing;it comes out of an oven with icing|दोस्त गाते हैं तब इसे काटते हैं;ओवन से निकलता है और ऊपर आइसिंग होती है
tea|चाय|chai|milk cup drink leaves sugar|दूध कप पी पत्ती चीनी|the morning kettle habit of millions;ginger makes it even better|सुबह उठते ही केतली में उबलती है;अदरक डालो तो मज़ा दुगना
milk|दूध|doodh dudh|white cow drink glass curd|सफ़ेद गाय पी गिलास दही|children are told to finish it for strong bones;paneer starts as this|हड्डियाँ मज़बूत करने को बच्चों को पिलाते हैं;पनीर इसी से बनता है
honey|शहद|shahad shehad|sweet bee hive sticky golden|मीठा मक्खी छत्ता चिपचिपा सुनहरा|a thick amber syrup from nature;it soothes a sore throat|गाढ़ा भूरा प्राकृतिक रस;गले की खराश में आराम देता है
salt|नमक|namak|white taste sea food sodium|सफ़ेद स्वाद समुद्र खाना खारा|without it dal tastes flat;a pinch is enough|इसके बिना दाल फीकी लगती है;चुटकी भर काफ़ी है
sun|सूरज|sooraj suraj surya|sky hot light day star|आसमान गर्म रोशनी दिन तारा|it rises in the east;plants need it to grow|पूरब से निकलता है;पौधे इसी के सहारे बढ़ते हैं
moon|चांद|chand chaand|night sky round white earth|रात आसमान गोल सफ़ेद पृथ्वी|it changes shape through the month;children call it uncle|महीने भर में आकार बदलता है;बच्चे इसे मामा कहते हैं
rain|बारिश|barish baarish varsha|water cloud umbrella wet monsoon|पानी बादल छाता गीला मानसून|drops fall and puddles form;farmers wait for it|बूंदें गिरती हैं और गड्ढे भर जाते हैं;किसान इसका इंतज़ार करते हैं
rainbow|इंद्रधनुष|indradhanush|colour seven sky rain arc|रंग सात आसमान बारिश धनुष|a curved band appears after a shower;violet to red across the heavens|फुहार के बाद आधा गोला दिखता है;बैंगनी से लाल तक पट्टी
river|नदी|nadi|water flow bank boat ganga|पानी बह किनारा नाव गंगा|it starts in the hills and ends at the ocean;bridges cross it|पहाड़ों से निकलकर सागर तक जाती है;इस पर पुल बनते हैं
mountain|पहाड़|pahad pahaad|high climb snow peak rock|ऊंचा चढ़ बर्फ़ चोटी चट्टान|trekkers reach its summit;much taller than a hill|पर्वतारोही इसके शिखर पर पहुँचते हैं;टीले से बहुत विशाल
desert|रेगिस्तान|registan marusthal|sand camel hot dry dune|रेत ऊंट गर्म सूखा टीला|a vast place where hardly anything grows;an oasis is rare there|दूर दूर तक जहाँ कुछ नहीं उगता;वहाँ पानी मुश्किल से मिलता है
forest|जंगल|jungle jangal van|tree animal wild green wood|पेड़ जानवर घना हरा वन|thousands of trunks and many creatures hide here;rangers protect it|अनगिनत तने और छिपे हुए जीव;वनरक्षक यहाँ गश्त लगाते हैं
tree|पेड़|ped vriksh|leaf branch root trunk wood|पत्ता डाली जड़ तना लकड़ी|it gives shade on a sunny afternoon;you can hang a swing from it|दोपहर में ठंडी छाँव देता है;इस पर झूला डाल सकते हैं
flower|फूल|phool phul|petal garden rose smell bloom|पंखुड़ी बगीचा गुलाब खुशबू खिल|a bud opens into this;people make garlands from it|कली खुलकर यही बनती है;इससे माला गूँथते हैं
train|रेलगाड़ी|train rail railgadi ट्रेन|engine track station coach ticket|इंजन पटरी स्टेशन डिब्बा टिकट|a long chain of carriages with a horn;it stops at platforms|लंबी कतार सीटी बजाती चलती है;प्लेटफॉर्म पर रुकती है
aeroplane|हवाई जहाज़|airplane plane hawai jahaz विमान|fly sky pilot wing airport|उड़ आसमान पायलट पंख अड्डा|you fasten a belt and look down on clouds;it speeds down a runway and lifts off|पेटी बाँधकर बादल नीचे दिखते हैं;पट्टी पर दौड़कर ऊपर जाता है
ship|जहाज़|jahaz|sea water sail captain boat|समुद्र पानी पाल कप्तान नाव|a huge floating carrier with cargo and an anchor;it docks at a harbour|लंगर वाला विशाल तैरता वाहन;बंदरगाह पर रुकता है
bicycle|साइकिल|saikil cycle sykal|wheel pedal ride two bell|पहिया पैडल चला दो घंटी|no fuel, just your legs;you balance on it while learning|बिना पेट्रोल, बस टांगों के ज़ोर से;सीखते समय संतुलन बनाना पड़ता है
car|कार|gaadi gadi मोटरकार|drive wheel road engine seat|चला पहिया सड़क इंजन सीट|a family vehicle with a steering and four doors;you park it in a garage|स्टीयरिंग और चार दरवाज़ों वाली सवारी;इसे गैरेज में खड़ा करते हैं
rocket|रॉकेट|raket|space moon launch fire astronaut|अंतरिक्ष चांद प्रक्षेपण आग यात्री|a countdown ends and it shoots upward;it carries satellites|उलटी गिनती के बाद सीधा ऊपर जाता है;उपग्रह लेकर जाता है
school|स्कूल|vidyalaya पाठशाला|teacher class student study book|शिक्षक कक्षा छात्र पढ़ाई किताब|children go there with bags every morning;it has a bell and a playground|सुबह बच्चे बस्ता लेकर वहाँ जाते हैं;वहाँ घंटा बजता है और मैदान होता है
hospital|अस्पताल|aspatal|doctor sick nurse medicine patient|डॉक्टर बीमार नर्स दवा मरीज़|you go there when you have a fever that will not stop;ambulances rush to it|तेज़ बुखार न उतरे तो वहाँ जाते हैं;एम्बुलेंस वहीं भागती है
market|बाज़ार|bazar bazaar|shop buy sell vegetable money|दुकान खरीद बेच सब्ज़ी पैसा|stalls, bargaining and crowds;you take a bag there on Sunday|ठेले, मोलभाव और भीड़;इतवार को थैला लेकर जाते हैं
temple|मंदिर|mandir|god pray bell priest worship|भगवान प्रार्थना घंटी पुजारी पूजा|people remove footwear before entering and get prasad;it has a tall spire|अंदर जाने से पहले चप्पल उतारते हैं और प्रसाद मिलता है;इसका ऊंचा शिखर होता है
library|पुस्तकालय|pustakalay लाइब्रेरी|book read quiet shelf borrow|किताब पढ़ शांत अलमारी उधार|silence is the rule among thousands of pages;a card lets you take titles home|हज़ारों पन्नों के बीच चुप रहना पड़ता है;सदस्य बनकर घर ले जा सकते हैं
kitchen|रसोई|rasoi रसोईघर|cook food stove utensil pot|पका खाना चूल्हा बर्तन कुकर|the room where meals are made;you hear the pressure whistle from here|घर का वह कमरा जहाँ भोजन बनता है;यहाँ से सीटी सुनाई देती है
umbrella|छाता|chhata chata छतरी|rain sun open wet cover|बारिश धूप खोल गीला ढक|you fold it away when the sky clears;it has ribs and a handle|आसमान साफ़ हो तो बंद कर देते हैं;इसमें तीलियाँ और हत्था होता है
clock|घड़ी|ghadi|time hour hand wall tick|समय घंटा सुई दीवार टिक|it wakes you with a ring;twelve numbers in a circle|अलार्म से जगाती है;गोले में बारह अंक
mirror|आईना|aaina aina शीशा दर्पण|glass face see reflection look|कांच चेहरा देख परछाई सूरत|you comb your hair in front of it;it shows you to yourself|इसके सामने बाल संवारते हैं;यह आपको आप ही दिखाता है
key|चाबी|chabi chaabi|lock open door metal ring|ताला खोल दरवाज़ा धातु छल्ला|small and jagged, you always lose it;a twist of it lets you in|छोटी दांतेदार चीज़ जो अक्सर खो जाती है;घुमाते ही अंदर जा सकते हैं
pen|कलम|kalam पेन|write ink paper pencil blue|लिख स्याही कागज़ पेंसिल नीली|you click it and sign your name;it lives in a shirt pocket|क्लिक करके दस्तखत करते हैं;कमीज़ की जेब में रहती है
book|किताब|kitab kitaab पुस्तक|read page story library write|पढ़ पन्ना कहानी पुस्तकालय लिख|it has a cover and chapters;you keep a marker inside|इसकी जिल्द और अध्याय होते हैं;बीच में निशान रखते हैं
phone|फ़ोन|fon mobile मोबाइल|call ring talk screen mobile|कॉल घंटी बात स्क्रीन|it lives in your pocket and buzzes;its battery needs filling every night|जेब में रहकर थरथराता है;रोज़ रात चार्ज करते हैं
camera|कैमरा|kaimra|photo picture lens click flash|फोटो तस्वीर लेंस क्लिक फ्लैश|everyone says cheese for it;it freezes a moment|इसके सामने सब मुस्कुराते हैं;एक पल को हमेशा के लिए कैद करता है
kite|पतंग|patang|fly sky string festival wind|उड़ आसमान डोर त्योहार हवा|paper diamonds fight on rooftops in January;someone shouts when it is cut|मकर संक्रांति पर छतों से लड़ाते हैं;कटने पर शोर मचता है
ball|गेंद|gend बॉल|round throw catch play bounce|गोल फेंक पकड़ खेल उछल|a sphere that children kick in the street;it breaks windows now and then|बच्चे इसे लात मारते फिरते हैं;कभी कभी खिड़की तोड़ देती है
cricket|क्रिकेट|krikket|bat ball wicket run match|बल्ला गेंद विकेट रन मैच|eleven players, an umpire and six in an over;gully game with a tree as stumps|ग्यारह खिलाड़ी और छह की एक ओवर;गली में पेड़ को स्टंप बनाकर खेलते हैं
drum|ढोल|dhol ड्रम|beat music sound wedding stick|बजा संगीत आवाज़ शादी थाप|its thumping makes a baraat dance;hollow with skin stretched on both ends|इसकी धमक पर बाराती थिरकते हैं;दोनों तरफ़ चमड़ा मढ़ा होता है
flute|बांसुरी|bansuri|music blow bamboo krishna sweet|संगीत फूंक बांस कृष्ण मधुर|a hollow reed with holes that sings;shepherds play it in the evening|छेदों वाली खोखली नली जो गाती है;ग्वाले शाम को इसे बजाते हैं
king|राजा|raja|queen crown palace throne rule|रानी मुकुट महल सिंहासन राज|the monarch in old stories;on the chess table you must protect this piece|पुरानी कहानियों का बादशाह;शतरंज में इसे बचाना पड़ता है
doctor|डॉक्टर|daktar चिकित्सक|hospital medicine sick patient cure|अस्पताल दवा बीमार मरीज़ इलाज|wears a white coat and a stethoscope;checks your tongue and pulse|सफ़ेद कोट और गले में स्टेथोस्कोप;जीभ और नब्ज़ देखता है
farmer|किसान|kisan kisaan|field crop grow plough village|खेत फसल उगा हल गांव|feeds the nation from dawn to dusk;sows before the monsoon|भोर से शाम तक देश का पेट भरता है;सावन आने तक बुआई निपटाता है
teacher|शिक्षक|shikshak अध्यापक टीचर|school class student teach board|स्कूल कक्षा छात्र पढ़ा बोर्ड|gives homework and checks notebooks;holds chalk all day|गृहकार्य देता है और कॉपी जाँचता है;दिन भर चॉक पकड़े रहता है
clown|जोकर|joker|circus funny laugh nose red|सर्कस मज़ाक हंस नाक लाल|a painted face with giant shoes;juggles to amuse children|रंगा चेहरा और बड़े जूते;बच्चों को बहलाने के लिए करतब करता है
astronaut|अंतरिक्ष यात्री|antariksh yatri एस्ट्रोनॉट|space rocket moon suit float|अंतरिक्ष रॉकेट चांद सूट तैर|a person who works weightless above the planet;trains for years and wears a helmet|धरती से बाहर बिना भार के काम करता इंसान;सालों अभ्यास करके हेलमेट पहनता है
wedding|शादी|shadi shaadi विवाह|bride groom marriage ring dance|दुल्हन दूल्हा विवाह अंगूठी नाच|two families, flower garlands and a feast;the couple walks around a sacred flame|दो परिवार, जयमाला और दावत;जोड़ा सात फेरे लेता है
birthday|जन्मदिन|janamdin बर्थडे|cake candle gift party age|केक मोमबत्ती तोहफ़ा पार्टी उम्र|once a year you become one number older;friends bring wrapped surprises|साल में एक बार आप एक साल बड़े होते हैं;दोस्त लिपटे हुए उपहार लाते हैं
diwali|दिवाली|deepawali दीपावली|light lamp cracker sweet festival|दीया रोशनी पटाखे मिठाई त्योहार|homes are cleaned and rows of diyas glow;Ram returned to Ayodhya|घर की सफ़ाई और कतार में जलते चिराग;राम अयोध्या लौटे थे
holi|होली|holee|colour water play festival spring|रंग पानी खेल त्योहार गुलाल|people chase each other with pichkaris;gujiya and painted faces|लोग पिचकारी लेकर दौड़ते हैं;गुझिया और पुते हुए चेहरे
sleep|नींद|neend nind|bed night dream rest pillow|बिस्तर रात सपना आराम तकिया|your eyes close and you snore;babies do it most of the day|आँखें बंद और खर्राटे शुरू;शिशु दिन भर यही करते हैं
swimming|तैराकी|tairaki तैरना स्विमिंग|water pool swim dive float|पानी तालाब तैर गोता|kicking your legs to stay up;you wear goggles for laps|हाथ पैर चलाकर ऊपर रहना;चश्मा लगाकर चक्कर लगाते हैं
ladder|सीढ़ी|seedhi sidhi|climb step high roof bamboo|चढ़ कदम ऊंचा छत बांस|painters carry it to reach ceilings;rungs one above another|पुताई वाले इसे कंधे पर लाते हैं;एक के ऊपर एक डंडे
broom|झाड़ू|jhadu jhaadu|sweep clean floor dust|साफ़ बुहार फर्श धूल कचरा|a bundle of sticks that tidies the courtyard;used first thing in the morning|तीलियों का गट्ठा जो आँगन चमकाता है;सुबह सबसे पहले चलती है
spoon|चम्मच|chammach|eat food stir metal fork|खा खाना हिला धातु कांटा|you dissolve sugar with it;a small scoop beside the plate|इससे शक्कर घोलते हैं;थाली के पास रखा नन्हा औज़ार
pillow|तकिया|takiya|bed head sleep soft cotton|बिस्तर सिर नींद नरम रुई|children have fights with it;you rest your cheek on it|बच्चे इससे लड़ाई करते हैं;गाल इस पर टिकाते हैं
shoe|जूता|joota juta|foot wear lace sock leather|पैर पहन फीता मोज़ा चमड़ा|you polish a pair before an interview;it goes on below the ankle|साक्षात्कार से पहले जोड़ी चमकाते हैं;चलते समय तलवे को बचाता है
crown|मुकुट|mukut ताज|king queen head gold jewel|राजा रानी सिर सोना रत्न|a winner of a pageant gets one;royalty balance it above the forehead|प्रतियोगिता जीतने वाले को पहनाते हैं;शाही माथे के ऊपर सजता है
nurse|नर्स|nars|hospital doctor patient medicine care|अस्पताल डॉक्टर मरीज़ दवा देखभाल|gives injections in a white uniform;looks after people in a ward through the night|सफ़ेद वर्दी में सुई लगाती है;रात भर वार्ड संभालती है
police|पुलिस|pulis|thief uniform law catch station|चोर वर्दी कानून पकड़ थाना|khaki clad people who keep order;you dial them in an emergency|खाकी वाले जो अमन रखते हैं;मुसीबत में इन्हें फ़ोन करते हैं
postman|डाकिया|dakiya|letter mail post deliver bag|चिट्ठी डाक पत्र थैला पहुंचा|he rides a cycle with envelopes;he brings money orders to grandmothers|साइकिल पर लिफ़ाफ़े लेकर घूमता है;दादी के नाम मनीऑर्डर लाता है
tailor|दर्ज़ी|darzi|cloth stitch needle sew machine|कपड़ा सिल सुई नाप मशीन|measures your shoulders with a tape;makes a new kurta before Eid|फ़ीते से कंधों की लंबाई लेता है;ईद से पहले नया कुर्ता बनाता है
barber|नाई|naai nai|hair cut salon scissors shave|बाल काट सैलून कैंची दाढ़ी|you sit in the tall seat with a sheet around your neck;snip snip near your ears|गले में चादर डालकर उसकी कुर्सी पर बैठते हैं;कानों के पास कच कच
balloon|गुब्बारा|gubbara|air party blow pop colour|हवा पार्टी फुला फूट रंग|it floats from a string and bursts with a bang;a seller carries a bunch at the mela|धागे पर तैरता है और धड़ाम से बोलता है;मेले में गुच्छा लेकर बेचते हैं
candle|मोमबत्ती|mombatti|wax light flame wick birthday|मोम रोशनी लौ बाती जन्मदिन|it shrinks as it glows;we blow these out and make a wish|जलते जलते छोटी होती जाती है;फूंक मारकर मन्नत मांगते हैं
blanket|कंबल|kambal|warm cover winter bed sleep|गर्म ओढ़ सर्दी बिस्तर ऊन|you pull it up to your chin on a chilly night;thick and woolly|ठिठुरती रात में ठुड्डी तक खींचते हैं;मोटा और रोएँदार
soap|साबुन|sabun|bath wash foam clean hand|नहा धो झाग साफ़ हाथ|a slippery bar that makes bubbles;it sits beside the tap|फिसलन भरी टिकिया जो बुलबुले बनाती है;नल के पास रखी होती है
toothbrush|टूथब्रश|brush ब्रश|teeth clean paste morning bristle|दांत साफ़ पेस्ट सुबह मंजन|you use it twice a day with something minty;it has tiny bristles|दिन में दो बार झाग के साथ चलता है;इसमें छोटे रेशे होते हैं
volcano|ज्वालामुखी|jwalamukhi|lava mountain erupt fire hot|लावा पहाड़ फट आग गर्म|the earth burps molten rock from it;ash clouds rise above it|धरती इससे पिघली चट्टान उगलती है;इसके ऊपर राख के बादल उठते हैं
island|टापू|tapu dweep द्वीप|water sea land around ocean|पानी समुद्र ज़मीन चारों सागर|a patch of earth you can only reach by boat;Lanka is one|बस कश्ती से पहुँचने वाला भूखंड;लंका ऐसी ही जगह थी
bridge|पुल|pul|river cross road water over|नदी पार सड़क पानी ऊपर|it joins two banks;trains rumble along its arches|दो किनारों को जोड़ता है;इसके मेहराबों पर गाड़ियाँ गुज़रती हैं
park|पार्क|paark उद्यान|garden play swing walk bench|बगीचा खेल झूला सैर बेंच|people jog here in the morning;children run to the slide in the evening|लोग सुबह यहाँ टहलते हैं;शाम को बच्चे फिसलपट्टी पर दौड़ते हैं
robot|रोबोट|yantramanav यंत्रमानव|machine metal computer human program|मशीन धातु कंप्यूटर इंसान यंत्र|it follows code and moves stiffly;factories use arms like this|आदेश के हिसाब से अकड़कर चलता है;कारखानों में ऐसे हाथ काम करते हैं
dinosaur|डायनासोर|dainasor|extinct big bones old reptile|लुप्त बड़ा हड्डी पुराना जानवर|it ruled the planet long before people;museums show its skeleton|इंसानों से बहुत पहले धरती पर घूमता था;संग्रहालय में इसका ढांचा रखा है
pumpkin|कद्दू|kaddu|vegetable orange big round seeds|सब्ज़ी नारंगी बड़ा गोल बीज|a heavy gourd that turned into a carriage;it makes a sweet and sour sabzi|परी कथा में यही बग्घी बन गया था;इसकी खट्टी मीठी तरकारी बनती है
samosa|समोसा|samose|snack potato fried triangle chutney|नाश्ता आलू तला तिकोना चटनी|a crisp three cornered treat with filling;served hot with tamarind at the stall|तीन कोनों वाला कुरकुरा पकवान;इमली के साथ गरमागरम परोसते हैं
jalebi|जलेबी|jilebi|sweet syrup orange spiral fried|मीठा चाशनी नारंगी गोल तला|squeezed in loops into hot oil;a sticky coil that drips|कड़ाही में घुमा घुमाकर डालते हैं;टपकती रसीली कुंडली
auto rickshaw|ऑटो रिक्शा|auto rickshaw ऑटो|three wheel ride meter driver|तीन पहिए सवारी मीटर चालक|a yellow and green buzzing taxi on the lane;you haggle over the fare before getting in|गली में फटफटाती पीली हरी टैक्सी;बैठने से पहले किराया तय करते हैं`;

const list = (s) => s.split(' ').filter(Boolean);
export const CARDS = RAW.split('\n').map((line) => {
  const [en, hi, roman, noEn, noHi, clueEn, clueHi] = line.split('|');
  return { en, hi, roman: list(roman), noEn: list(noEn), noHi: list(noHi), clueEn: clueEn.split(';'), clueHi: clueHi.split(';') };
});