// Truth or Dare prompts written for this game, safe for all ages in every mode: nothing risky,
// nothing about romance or bodies, nothing that needs food, drink, heat, height or leaving home.
// Each line: English|हिंदी
// An optional third field `teen` marks a prompt left out while the room is family-safe (partykit/rating.js).
const parse = (raw) => raw.split('\n').map((l) => { const [en, hi, rating] = l.split('|'); return rating ? { en, hi, rating } : { en, hi }; });

export const PROMPTS = {
  kids: {
    truth: parse(`What is your favourite cartoon and why?|आपका पसंदीदा कार्टून कौन सा है और क्यों?
If you could have any pet, what would you pick?|अगर कोई भी पालतू जानवर रख सकें तो कौन सा रखेंगे?
What food do you secretly hide from?|कौन सा खाना देखकर आप छिप जाते हैं?
What is the funniest thing you saw this week?|इस हफ़्ते की सबसे मज़ेदार बात क्या थी?
Which superpower would you choose?|आप कौन सी जादुई ताकत चुनेंगे?
What did you last pretend you were?|पिछली बार खेल में आप क्या बने थे?
What makes you laugh every single time?|किस बात पर आपको हर बार हंसी आती है?
Which school subject would you teach for one day?|एक दिन के लिए कौन सा विषय पढ़ाना चाहेंगे?
What is something you are proud of making?|अपनी बनाई किस चीज़ पर आपको गर्व है?
What scared you when you were little but not now?|छोटे में किससे डरते थे जिससे अब नहीं डरते?
Who in this group makes the best faces?|इस टोली में सबसे अच्छे मुंह कौन बनाता है?
What would you name a new planet?|नए ग्रह का नाम क्या रखेंगे?
Which animal sound can you do best?|कौन से जानवर की आवाज़ आप सबसे अच्छी निकालते हैं?
What game could you play all day?|कौन सा खेल आप दिन भर खेल सकते हैं?
What is the best gift you ever got?|आज तक का सबसे अच्छा तोहफ़ा कौन सा था?
If toys could talk, what would yours say?|अगर खिलौने बोलते तो आपका क्या कहता?`),
    dare: parse(`Walk like a penguin across the room.|पेंगुइन की तरह कमरे में चलकर दिखाइए।
Make three animal sounds in a row.|लगातार तीन जानवरों की आवाज़ निकालिए।
Sing the first line of any song like an opera singer.|किसी गाने की पहली पंक्ति शास्त्रीय गायक की तरह गाइए।
Hop on one foot and count to ten.|एक पैर पर फुदकते हुए दस तक गिनिए।
Draw a cat in the air with your elbow.|कोहनी से हवा में बिल्ली बनाइए।
Say your name backwards three times.|अपना नाम तीन बार उलटा बोलिए।
Be a robot until your next turn.|अगली बारी तक रोबोट बनकर बात कीजिए।
Freeze like a statue for twenty seconds.|बीस सेकंड मूर्ति बनकर खड़े रहिए।
Do your best monkey dance.|अपना सबसे बढ़िया बंदर नाच दिखाइए।
Tell a story about a flying shoe in three lines.|उड़ते जूते की तीन पंक्तियों की कहानी सुनाइए।
Give everyone a compliment.|सबकी एक एक तारीफ़ कीजिए।
Speak in rhymes for one turn.|एक बारी तक तुक मिलाकर बोलिए।
Make the silliest face you can and hold it.|सबसे अजीब चेहरा बनाइए और थामे रखिए।
Name five fruits before someone counts to ten.|दस गिने जाने से पहले पांच फल बताइए।
Pretend to be a news reader telling what you ate today.|समाचार वाचक बनकर बताइए आज आपने क्या खाया।
Clap a rhythm and let others copy it.|ताली की एक लय बजाइए और सब दोहराएं।`),
  },
  family: {
    truth: parse(`What is a family story you never get tired of?|घर का कौन सा किस्सा सुनकर आप कभी नहीं ऊबते?
Which dish at home do you wish came more often?|घर का कौन सा पकवान आप और बार चाहते हैं?
What was your first job or first chore?|आपका पहला काम या पहली ज़िम्मेदारी क्या थी?
Who in the family is the best storyteller?|परिवार में सबसे अच्छा किस्सागो कौन है?
What did you want to become as a child?|बचपन में आप क्या बनना चाहते थे?
What small habit of yours annoys others at home?|आपकी कौन सी छोटी आदत से घर वाले झुंझलाते हैं?
Which trip would you happily repeat?|कौन सी यात्रा आप खुशी से दोबारा करेंगे?
What is something you learned from someone younger?|अपने से छोटे किसी से आपने क्या सीखा?
What is the last thing you fixed yourself?|आखिरी चीज़ कौन सी थी जो आपने खुद ठीक की?
Which old song takes you back?|कौन सा पुराना गाना आपको पुराने दिनों में ले जाता है?
What would you cook if you had to feed everyone tonight?|आज रात सबको खिलाना हो तो क्या पकाएंगे?
What did you last thank someone for?|पिछली बार आपने किसी का शुक्रिया किस बात पर किया?
What is your favourite festival memory?|त्योहार की आपकी सबसे प्यारी याद कौन सी है?
Which household job would you give up forever?|घर का कौन सा काम आप हमेशा के लिए छोड़ना चाहेंगे?
What nickname did you have?|आपका घर का नाम क्या था?
What are you looking forward to this month?|इस महीने किस बात का इंतज़ार है?`),
    dare: parse(`Imitate a relative saying good morning, kindly.|किसी रिश्तेदार की तरह प्यार से सुप्रभात कहिए।
Hum a tune until someone names it.|धुन गुनगुनाइए जब तक कोई पहचान न ले।
Show your best dance step from a wedding.|शादी वाला अपना सबसे अच्छा ठुमका दिखाइए।
Describe your day as a cricket commentary.|अपने दिन का क्रिकेट कमेंट्री की तरह वर्णन कीजिए।
Make up a short slogan for your family.|अपने परिवार के लिए छोटा नारा बनाइए।
Say a tongue twister twice without stopping.|कोई ज़बान अटकाने वाला वाक्य दो बार बिना रुके बोलिए।
Act out how you wake up in the morning.|सुबह आप कैसे उठते हैं, करके दिखाइए।
Sell a spoon to the group like a street seller.|फेरीवाले की तरह सबको एक चम्मच बेचिए।
Give a one minute speech about socks.|मोज़ों पर एक मिनट का भाषण दीजिए।
Teach everyone a word from another language.|सबको किसी दूसरी भाषा का एक शब्द सिखाइए।
Pose like a famous statue you invent.|अपनी गढ़ी किसी मशहूर मूर्ति की मुद्रा बनाइए।
Tell a joke that is clean and short.|कोई छोटा और साफ़ सुथरा चुटकुला सुनाइए।
Sing a lullaby to a cushion.|तकिए को लोरी सुनाइए।
Name a song for each person here.|यहां हर व्यक्ति के लिए एक गाना बताइए।
Walk like a model carrying an invisible pot.|सिर पर अदृश्य घड़ा लेकर इठलाकर चलिए।
Recite the alphabet with a dramatic voice.|नाटकीय आवाज़ में वर्णमाला सुनाइए।`),
  },
  friends: {
    truth: parse(`What is the most harmless lie you have told a friend?|दोस्त से बोला आपका सबसे मासूम झूठ क्या था?|teen
Which app do you open first in the morning?|सुबह सबसे पहले कौन सा ऐप खोलते हैं?
What is your most used phrase?|आप सबसे ज़्यादा कौन सा जुमला बोलते हैं?
When did you last laugh till your stomach hurt?|पिछली बार पेट दुखने तक कब हंसे थे?
Which friend here would survive best on an island?|यहां कौन सा दोस्त टापू पर सबसे अच्छा टिकेगा?
What is a talent you pretend to have?|कौन सा हुनर है जिसके होने का आप दिखावा करते हैं?
What is the strangest thing in your bag or drawer?|आपके बस्ते या दराज़ की सबसे अजीब चीज़ क्या है?
What did you last search for that was silly?|आपने पिछली बार कौन सी बेतुकी चीज़ खोजी?|teen
Which film ending would you rewrite?|किस कहानी का अंत आप बदलना चाहेंगे?
What is your worst haircut story?|आपके सबसे बिगड़े बाल कटाई का किस्सा क्या है?
Who here replies the slowest?|यहां सबसे देर से जवाब कौन देता है?|teen
What would your autobiography be called?|आपकी आत्मकथा का नाम क्या होगा?
What habit would you like to start?|कौन सी नई आदत शुरू करना चाहते हैं?
What is something you changed your mind about?|किस बात पर आपकी राय बदल गई?
What is the best advice a friend gave you?|किसी दोस्त की सबसे अच्छी सलाह क्या थी?
Which chore do you dodge most cleverly?|कौन सा काम आप सबसे चालाकी से टालते हैं?`),
    dare: parse(`Speak in a movie trailer voice until your next turn.|अगली बारी तक फ़िल्म के प्रचार वाली आवाज़ में बोलिए।
Invent a handshake with the player before you.|अपने से पहले वाले खिलाड़ी के साथ नया हाथ मिलाने का तरीका बनाइए।
Act out your last message without words.|अपना आखिरी संदेश बिना बोले करके दिखाइए।
Do a slow motion victory lap in your seat.|बैठे बैठे धीमी चाल में जीत का जश्न मनाइए।
Make up a jingle about the player on your left.|बाईं ओर वाले खिलाड़ी पर एक छोटा गीत बनाइए।|teen
Balance a book on your head while you say a poem.|सिर पर किताब रखकर कविता सुनाइए।
Describe a friend using only food names, kindly.|सिर्फ़ खाने के नामों से किसी दोस्त का प्यार से वर्णन कीजिए।|teen
Say three nice things about yourself loudly.|अपनी तीन अच्छी बातें ज़ोर से बताइए।
Mime riding a bus at rush hour.|भीड़ भरी बस में सफ़र का मूक अभिनय कीजिए।
Give a weather report for this room.|इस कमरे का मौसम समाचार सुनाइए।
Do an impression of your favourite cartoon voice.|पसंदीदा कार्टून की आवाज़ की नकल कीजिए।
Talk for thirty seconds without saying the word I.|तीस सेकंड तक "मैं" कहे बिना बोलिए।
Create a superhero pose and name it.|एक नायक वाली मुद्रा बनाइए और उसका नाम रखिए।
Count down from twenty in a whisper and then cheer.|बीस से उलटी गिनती फुसफुसाकर गिनिए फिर जयकार कीजिए।
Pretend to open a present that keeps getting smaller.|ऐसा तोहफ़ा खोलने का अभिनय कीजिए जो छोटा होता जाए।
Rap two lines about homework or work.|पढ़ाई या काम पर दो पंक्तियां तेज़ लय में गाइए।`),
  },
};
