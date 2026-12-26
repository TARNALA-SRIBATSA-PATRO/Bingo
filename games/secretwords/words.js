// The Secret Words bank and its word associations. Original, family-safe.
// WORDS: "english:hindi". THEMES: "english clue words|hindi clue words|member words". A word's
// vector is the set of themes it belongs to; bots clue and guess from these vectors only.
export const WORDS = ('lion:शेर tiger:बाघ elephant:हाथी monkey:बंदर horse:घोड़ा cow:गाय dog:कुत्ता cat:बिल्ली camel:ऊँट snake:साँप frog:मेंढक '
  + 'fish:मछली whale:व्हेल crab:केकड़ा turtle:कछुआ parrot:तोता peacock:मोर owl:उल्लू eagle:बाज़ crow:कौआ duck:बत्तख bee:मधुमक्खी butterfly:तितली ant:चींटी spider:मकड़ी '
  + 'mango:आम banana:केला apple:सेब grapes:अंगूर coconut:नारियल carrot:गाजर potato:आलू onion:प्याज़ tomato:टमाटर chilli:मिर्च rice:चावल bread:रोटी '
  + 'milk:दूध honey:शहद sugar:चीनी salt:नमक tea:चाय icecream:आइसक्रीम cake:केक sweet:मिठाई '
  + 'sun:सूरज moon:चाँद star:तारा cloud:बादल rain:बारिश snow:बर्फ़ wind:हवा rainbow:इंद्रधनुष river:नदी ocean:सागर mountain:पहाड़ desert:रेगिस्तान forest:जंगल island:टापू cave:गुफा '
  + 'tree:पेड़ flower:फूल leaf:पत्ता seed:बीज grass:घास lotus:कमल rose:गुलाब '
  + 'car:कार bus:बस train:रेलगाड़ी plane:विमान ship:जहाज़ boat:नाव bicycle:साइकिल rocket:रॉकेट wheel:पहिया road:सड़क bridge:पुल '
  + 'house:घर school:स्कूल temple:मंदिर palace:महल fort:किला market:बाज़ार hospital:अस्पताल farm:खेत well:कुआँ tower:मीनार '
  + 'book:किताब pen:कलम paper:कागज़ clock:घड़ी lamp:दीया mirror:आईना key:चाबी lock:ताला umbrella:छाता bag:बस्ता shoe:जूता cap:टोपी ring:अंगूठी crown:मुकुट '
  + 'ball:गेंद bat:बल्ला kite:पतंग drum:ढोल flute:बाँसुरी bell:घंटी camera:कैमरा phone:फ़ोन radio:रेडियो computer:कंप्यूटर '
  + 'chair:कुर्सी bed:पलंग door:दरवाज़ा window:खिड़की pot:घड़ा spoon:चम्मच plate:थाली broom:झाड़ू ladder:सीढ़ी rope:रस्सी needle:सुई hammer:हथौड़ा '
  + 'king:राजा queen:रानी doctor:डॉक्टर teacher:शिक्षक farmer:किसान soldier:सैनिक pilot:पायलट cook:रसोइया thief:चोर clown:जोकर '
  + 'eye:आँख hand:हाथ foot:पैर tooth:दाँत nose:नाक heart:दिल gold:सोना silver:चाँदी diamond:हीरा stone:पत्थर sand:रेत glass:काँच')
  .split(' ').map((p) => { const [en, hi] = p.split(':'); return { en, hi }; });

const RAW = `jungle wild|जंगल जंगली|lion tiger elephant monkey snake forest tree peacock owl
zoo|चिड़ियाघर|lion tiger elephant monkey camel snake peacock turtle
pet|पालतू|dog cat parrot fish horse cow turtle
farm village|गाँव खेती|cow horse farmer farm well duck seed rice grass
ride|सवारी|horse camel elephant bicycle boat car bus train
water wet|पानी गीला|fish whale crab turtle frog duck river ocean rain well boat ship lotus pot
sea beach|समुद्र किनारा|whale crab ocean ship island sand fish salt turtle
bird|पक्षी चिड़िया|parrot peacock owl eagle crow duck
fly|उड़ना उड़ान|parrot eagle crow bee butterfly plane rocket kite pilot owl
wings|पंख|bee butterfly eagle parrot plane owl peacock duck
insect|कीड़ा|bee butterfly ant spider
night|रात|moon star owl lamp bed thief
sky|आसमान आकाश|sun moon star cloud rainbow plane kite eagle rocket
space|अंतरिक्ष|sun moon star rocket
weather season|मौसम|sun cloud rain snow wind rainbow umbrella
monsoon|मानसून सावन|rain cloud rainbow umbrella frog peacock river
cold winter|ठंड सर्दी|snow icecream mountain cap tea wind
hot summer|गर्म गर्मी|sun desert tea chilli lamp icecream mango sand
desert|मरुस्थल|camel sand desert snake sun
nature|प्रकृति कुदरत|forest river mountain tree flower leaf rainbow
garden|बगीचा बाग|flower rose butterfly bee grass tree leaf seed
green|हरा|leaf grass tree parrot frog forest
red|लाल|apple tomato chilli rose heart
yellow|पीला|sun banana mango gold honey
white|सफ़ेद|milk snow cloud salt sugar rice moon silver tooth
black|काला|crow night hair cave ant
round|गोल|ball wheel moon sun ring bread plate clock coconut apple
long|लंबा|snake train rope ladder road bridge flute river needle
big huge|बड़ा विशाल|elephant whale mountain ocean ship tower palace
small tiny|छोटा नन्हा|ant bee seed needle ring key frog
fruit|फल|mango banana apple grapes coconut
vegetable|सब्ज़ी|carrot potato onion tomato chilli
kitchen|रसोई|pot spoon plate cook salt rice onion bread tomato potato
food meal|खाना भोजन|rice bread potato cake sweet fish plate cook spoon
dessert treat|दावत मीठा|icecream cake sweet honey sugar mango
drink|पेय पीना|milk tea coconut pot glass
breakfast|नाश्ता|bread milk tea banana apple honey
festival|त्योहार उत्सव|lamp sweet drum kite temple flower
party birthday|जन्मदिन पार्टी|cake icecream clown drum sweet cap
travel trip|सफ़र यात्रा|car bus train plane ship road bag pilot
traffic vehicle|वाहन गाड़ी|car bus bicycle road wheel train
engine|इंजन|car bus train plane ship rocket
royal|शाही राजसी|king queen palace crown fort elephant diamond ring
history old|इतिहास पुराना|fort palace temple king soldier tower cave
jewel treasure|गहना खज़ाना|gold silver diamond ring crown key
shine bright|चमक रोशनी|sun star diamond gold silver lamp mirror moon
study class|पढ़ाई कक्षा|school book pen paper teacher bag clock computer chair
write|लिखना|pen paper book computer teacher
job work|काम नौकरी|doctor teacher farmer soldier pilot cook
health sick|सेहत बीमार|doctor hospital milk apple heart tooth needle
face body|चेहरा शरीर|eye nose tooth hand foot heart
see look|देखना नज़र|eye mirror camera window glass
wear clothes|पहनना कपड़े|shoe cap ring crown bag
game play|खेल मैदान|ball bat kite clown
cricket match|क्रिकेट मुकाबला|ball bat cap soldier
music sound|संगीत आवाज़|drum flute bell radio phone
call news|खबर बातें|phone radio computer paper parrot
machine gadget|मशीन बिजली|camera phone radio computer clock
time|समय वक्त|clock sun moon bell
room furniture|कमरा फर्नीचर|chair bed door window mirror lamp
home|मकान आशियाना|house door window bed pot broom lock
safety secure|सुरक्षा पहरा|lock key door fort soldier dog
clean|सफ़ाई साफ़|broom water mirror
climb high|चढ़ना ऊँचा|ladder mountain tower monkey tree rope
tool build|औज़ार बनाना|hammer needle rope ladder wheel stone
sew thread|सिलाई धागा|needle rope kite
hard solid|कठोर सख्त|stone diamond hammer coconut turtle
break fragile|नाज़ुक टूटना|glass mirror pot
dark hidden|अंधेरा छिपा|cave thief night owl lock
sweetness sticky|चिपचिपा रस|honey sugar mango grapes
shop buy|दुकान खरीद|market bag fruit sweet gold
fun laugh|मज़ा हँसी|clown monkey party kite
loud|शोर|drum bell train plane dog
fast speed|तेज़ रफ़्तार|rocket eagle tiger horse train car wind
slow|धीमा सुस्त|turtle cow ant boat
climb web|जाल|spider fish thief
love|प्यार मोहब्बत|heart rose ring queen
building|इमारत|house school hospital market temple palace fort tower bridge
town city|शहर नगर|school hospital market bridge road bus
limb|अंग|hand foot nose eye
walk step|चलना कदम|foot shoe road bridge
smell|गंध महक|nose rose flower onion
farming soil|मिट्टी उपज|farm carrot potato onion seed rice
pond|तालाब|lotus frog duck fish turtle
round island coast|तट|island boat ship coconut
grip hold|पकड़|hand bag key rope
pointed|नुकीला|needle tooth pen cap crown tower
animal house|प्राणी|cat dog cow farm
hop rabbit|उछल कूद|carrot frog ball
family elders|परिवार|house school cat
curious quiet|चुपचाप|cat owl turtle snake`;

export const THEMES = RAW.split('\n').map((line) => {
  const [en, hi, members] = line.split('|');
  const set = new Set(members.split(' '));
  return { en: en.split(' '), hi: hi.split(' '), members: WORDS.map((w, i) => (set.has(w.en) ? i : -1)).filter((i) => i >= 0) };
});
