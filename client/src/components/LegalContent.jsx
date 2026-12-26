import React from 'react';
import { useLang } from '../i18n';
import { useSiteSettings } from '../utils/siteSettings.js';
import './LegalContent.css';

// Privacy policy and terms. Every statement here describes what the code does; update it when
// data collection or retention changes (see docs/store/content-rating.md).
const APP_NAME = 'Khel Mandi';
// Filled in when the page renders: the site's own address, and the contact email set in the admin panel.
const DOMAIN = '{{DOMAIN}}';
const CONTACT_EMAIL = '{{CONTACT_EMAIL}}';
const DEVELOPER = 'Tarnala Sribatsa Patro';

// A section body is a list of paragraphs (strings) and bullet lists (arrays of strings).
const EN = {
  badge: 'Privacy and terms',
  title: 'Privacy Policy and Terms of Use',
  effective: 'Effective date: 26 December 2026. Developer:',
  sections: [
    ['About this policy', [
      `${APP_NAME} (${DOMAIN}) is a free collection of games you can play alone, with friends or with other players. It is made by ${DEVELOPER}. This page explains what information the app keeps, why, and for how long, and the rules for using it.`,
    ]],
    ['What we do not ask for', [
      'There are no accounts, passwords or sign-in. We do not ask for your email address, phone number, contacts, photos, location or payment details. There are no ads, no purchases and no third-party advertising or tracking cookies. We do not sell your data.',
    ]],
    ['What we keep on our server', [
      [
        'Random device identifiers: created by the app on your device so that rooms, friends, scores and counts work without an account.',
        'Display name: the name you type. Other players in your room, your friends and weekly leaderboards can see it.',
        'Game data: rooms and moves while a game is running, results, weekly leaderboard scores, and a record of an invite reward.',
        'Friends: your friend code, friend list, friend requests, alert settings and when you were last seen.',
        'Usage counts: first and last visit, number of visits, whether the app is installed, the browser and device description sent by your browser, and results of games against the computer.',
        'Notifications: if you allow them, the push address and keys given by your browser, your language, and whether you have tried games other than Bingo.',
        'Error reports: if the app fails, the error text, the page, the app version and the browser description.',
        'Messages you send us: your support message or player report, your display name, app version, device description, and a reply contact only if you add one. A player report also includes the room code, the reported name and the last ten chat messages on your screen.',
      ],
      'Your internet address (IP address) is used for a short time in memory to limit abuse. We do not save it in the app database. Our hosting provider may keep its own server logs.',
    ]],
    ['Chat and voice', [
      'Room chat is passed live to the people in the room, and public messages can also be seen by people watching the room. A word filter hides many abusive words, but it cannot catch everything. We do not save chat on our server. The only exception is the recent lines attached to a report that a player sends.',
      'Push-to-talk voice, where available, goes directly between players and is not recorded by us. It needs your permission to use the microphone. To connect voice, your device and the other players in the room exchange network details, which can include your IP address. A public server run by Google, and sometimes a relay server, help make the connection.',
      'Anyone in a room can copy or record what they see or hear. Do not share personal details with people you do not know.',
    ]],
    ['What stays on your device', [
      'Your browser storage holds your name, device identifiers, friend code, favourite and recent games, statistics, achievements, settings, and the details needed to return to a room. Clearing site data or removing the app erases these from your device. It does not erase what is already on our server.',
    ]],
    ['How long we keep data', [
      [
        'Rooms and their game state: until the room closes. Inactive rooms are closed automatically.',
        'Weekly leaderboards: the current week and the previous week.',
        'Error reports grouped for review: seven days. A short server event log, which can include player names and error details, holds a limited number of the most recent entries.',
        'Daily activity totals: 120 days. Round statistics, which include the winner name: the most recent 500 rounds.',
        'Friend profiles with no friends or requests: removed after 30 days without use. Profiles with friends or requests are kept until you ask us to delete them.',
        'Usage records, invite reward records and notification addresses: kept until you ask us to delete them. A notification address is also removed when your browser reports that it no longer works.',
        'Support messages and reports: a limited number of the most recent messages, until deleted by us.',
      ],
    ]],
    ['Why we use it and who else receives it', [
      'We use this information to run the games, show names and scores, send the alerts you allow, fix faults, stop abuse and understand which parts of the app are used.',
      'We share it only with services needed to run the app: our hosting and database providers, the push service of your browser maker, Google Fonts (which receives your IP address when the app loads its lettering), and the voice connection servers described above. We may disclose information if the law requires it.',
    ]],
    ['Your choices and deletion', [
      'You can turn turn alerts off in the menu, and block all notifications in your browser or phone settings. You can remove friends in the app.',
      `To ask for a copy, a correction or deletion of your data, write to ${CONTACT_EMAIL}, or use Support in the menu. Tell us your display name and friend code so that we can find your records. We aim to complete requests within 30 days. Some records may be kept longer if needed to deal with abuse or to follow the law.`,
    ]],
    ['Children', [
      'The app is meant for people aged 13 and above. Anyone under 18 should use it only with the permission and supervision of a parent or guardian. Chat, voice and public rooms let you meet other people. Parents can turn chat off when creating a room, or set up private rooms. If you believe a child has given us information without permission, contact us and we will delete it.',
    ]],
    ['Rules for using the app', [
      'Be polite. Do not use abusive, obscene, hateful, unlawful or harmful names, messages or game text. Do not pretend to be someone else, cheat, run automated tools, or try to disrupt or break into the service. We may mute, remove or block players who break these rules.',
      'In quick match, if nobody is available within a few seconds, a computer player may take the empty seat and may be shown with an ordinary player name.',
    ]],
    ['No money and no gambling', [
      'The games are for entertainment only. There is no real-money play, betting, wagering or cash prize. Points, coins, wins and leaderboard places have no money value and cannot be bought, sold or exchanged.',
    ]],
    ['Ownership', [
      `The app, its code, design and artwork belong to ${DEVELOPER}, except parts used under their own licences. Do not copy or redistribute them without written permission.`,
    ]],
    ['Service and liability', [
      'The app is provided as it is and as available, without warranties. Rooms, scores and saved progress can be lost because of faults, maintenance or cleared browser storage. To the extent the law allows, the developer is not liable for indirect or consequential loss arising from use of the app. Nothing here limits rights that the law does not allow to be limited.',
    ]],
    ['Changes, law and contact', [
      'We may update this page. The effective date shows the latest version, and continuing to use the app means you accept it.',
      `These terms are governed by the laws of India. For questions, complaints or legal notices, write to ${CONTACT_EMAIL}.`,
    ]],
  ],
};

const HI = {
  badge: 'प्राइवेसी और नियम',
  title: 'प्राइवेसी पॉलिसी और इस्तेमाल के नियम',
  effective: 'लागू होने की तारीख: 26 दिसंबर 2026. डेवलपर:',
  sections: [
    ['इस पॉलिसी के बारे में', [
      `${APP_NAME} (${DOMAIN}) खेलों का एक मुफ़्त संग्रह है, जिसे आप अकेले, दोस्तों के साथ या दूसरे खिलाड़ियों के साथ खेल सकते हैं। इसे ${DEVELOPER} ने बनाया है। यह पेज बताता है कि ऐप कौन-सी जानकारी रखता है, क्यों और कितने समय तक, और ऐप इस्तेमाल करने के नियम क्या हैं।`,
    ]],
    ['हम क्या नहीं माँगते', [
      'कोई अकाउंट, पासवर्ड या साइन-इन नहीं है। हम आपका ईमेल, फ़ोन नंबर, संपर्क सूची, फ़ोटो, लोकेशन या भुगतान की जानकारी नहीं माँगते। न विज्ञापन हैं, न ख़रीदारी, न किसी दूसरी कंपनी की विज्ञापन या ट्रैकिंग कुकी। हम आपका डेटा नहीं बेचते।',
    ]],
    ['हमारे सर्वर पर क्या रहता है', [
      [
        'रैंडम डिवाइस पहचान: ऐप इसे आपके डिवाइस पर बनाता है, ताकि बिना अकाउंट के रूम, दोस्त, स्कोर और गिनती काम करें।',
        'दिखने वाला नाम: जो नाम आप लिखते हैं। इसे आपके रूम के खिलाड़ी, आपके दोस्त और साप्ताहिक लीडरबोर्ड देख सकते हैं।',
        'खेल का डेटा: चल रहे खेल के रूम और चालें, नतीजे, साप्ताहिक लीडरबोर्ड के स्कोर और बुलावे के इनाम का रिकॉर्ड।',
        'दोस्त: आपका फ़्रेंड कोड, दोस्तों की सूची, अनुरोध, सूचना की सेटिंग और आप आख़िरी बार कब आए।',
        'इस्तेमाल की गिनती: पहली और पिछली विज़िट, विज़िट की संख्या, ऐप इंस्टॉल है या नहीं, ब्राउज़र का भेजा हुआ ब्राउज़र और डिवाइस का विवरण, और कंप्यूटर के ख़िलाफ़ खेलों के नतीजे।',
        'सूचनाएँ: अगर आप अनुमति देते हैं, तो ब्राउज़र से मिला पुश पता और कुंजियाँ, आपकी भाषा, और आपने बिंगो के अलावा कोई खेल खेला है या नहीं।',
        'गड़बड़ी की रिपोर्ट: ऐप में गड़बड़ी होने पर त्रुटि का संदेश, पेज, ऐप का वर्ज़न और ब्राउज़र का विवरण।',
        'आपके भेजे संदेश: सहायता संदेश या खिलाड़ी की शिकायत, आपका नाम, ऐप का वर्ज़न, डिवाइस का विवरण, और जवाब के लिए संपर्क (सिर्फ़ अगर आप दें)। खिलाड़ी की शिकायत के साथ रूम कोड, उस खिलाड़ी का नाम और आपकी स्क्रीन के आख़िरी दस चैट संदेश भी जाते हैं।',
      ],
      'आपका इंटरनेट पता (IP address) दुरुपयोग रोकने के लिए थोड़े समय तक मेमरी में इस्तेमाल होता है। हम इसे ऐप के डेटाबेस में नहीं रखते। हमारी होस्टिंग कंपनी अपने सर्वर लॉग रख सकती है।',
    ]],
    ['चैट और आवाज़', [
      'रूम की चैट सीधे रूम के लोगों तक पहुँचाई जाती है, और सबके लिए भेजे संदेश रूम देखने वाले भी पढ़ सकते हैं। एक शब्द-फ़िल्टर कई गंदे शब्द छिपा देता है, पर हर बात नहीं पकड़ सकता। हम चैट को सर्वर पर सेव नहीं करते। अपवाद सिर्फ़ वे हाल के संदेश हैं जो किसी खिलाड़ी की शिकायत के साथ आते हैं।',
      'बटन दबाकर बोलने वाली आवाज़, जहाँ उपलब्ध है, सीधे खिलाड़ियों के बीच जाती है और हम उसे रिकॉर्ड नहीं करते। इसके लिए माइक की अनुमति चाहिए। आवाज़ जोड़ने के लिए आपका डिवाइस और रूम के दूसरे खिलाड़ी नेटवर्क की जानकारी का लेन-देन करते हैं, जिसमें आपका IP address हो सकता है। कनेक्शन बनाने में Google का एक सार्वजनिक सर्वर और कभी-कभी एक रिले सर्वर मदद करता है।',
      'रूम में मौजूद कोई भी व्यक्ति दिखने या सुनाई देने वाली बात कॉपी या रिकॉर्ड कर सकता है। अनजान लोगों को अपनी निजी जानकारी न दें।',
    ]],
    ['आपके डिवाइस पर क्या रहता है', [
      'ब्राउज़र स्टोरेज में आपका नाम, डिवाइस पहचान, फ़्रेंड कोड, पसंदीदा और हाल के खेल, आँकड़े, उपलब्धियाँ, सेटिंग्स और रूम में लौटने की जानकारी रहती है। साइट डेटा मिटाने या ऐप हटाने से यह आपके डिवाइस से मिट जाता है। सर्वर पर पहले से मौजूद जानकारी इससे नहीं मिटती।',
    ]],
    ['डेटा कितने समय तक रहता है', [
      [
        'रूम और खेल की स्थिति: रूम बंद होने तक। खाली पड़े रूम अपने-आप बंद हो जाते हैं।',
        'साप्ताहिक लीडरबोर्ड: इस हफ़्ते और पिछले हफ़्ते का।',
        'समीक्षा के लिए जमा गड़बड़ी रिपोर्ट: सात दिन। सर्वर की एक छोटी घटना सूची, जिसमें खिलाड़ियों के नाम और त्रुटि का विवरण हो सकता है, सिर्फ़ सबसे हाल की सीमित प्रविष्टियाँ रखती है।',
        'रोज़ की गतिविधि की कुल गिनती: 120 दिन। राउंड के आँकड़े, जिनमें विजेता का नाम होता है: सबसे हाल के 500 राउंड।',
        'बिना दोस्त या अनुरोध वाली फ़्रेंड प्रोफ़ाइल: 30 दिन इस्तेमाल न होने पर हटा दी जाती है। दोस्त या अनुरोध वाली प्रोफ़ाइल आपके हटाने के लिए कहने तक रहती है।',
        'इस्तेमाल के रिकॉर्ड, बुलावे के इनाम के रिकॉर्ड और सूचना के पते: आपके हटाने के लिए कहने तक। जब ब्राउज़र बताए कि सूचना का पता अब काम नहीं करता, तब भी वह हटा दिया जाता है।',
        'सहायता संदेश और शिकायतें: सबसे हाल के सीमित संदेश, जब तक हम उन्हें हटा न दें।',
      ],
    ]],
    ['हम इसका क्या करते हैं और यह किसे मिलता है', [
      'इस जानकारी का इस्तेमाल खेल चलाने, नाम और स्कोर दिखाने, आपकी अनुमति वाली सूचनाएँ भेजने, गड़बड़ी ठीक करने, दुरुपयोग रोकने और यह समझने के लिए होता है कि ऐप के कौन-से हिस्से इस्तेमाल होते हैं।',
      'यह सिर्फ़ ऐप चलाने के लिए ज़रूरी सेवाओं को मिलती है: होस्टिंग और डेटाबेस कंपनियाँ, आपके ब्राउज़र बनाने वाली कंपनी की पुश सेवा, Google Fonts (अक्षर लोड करते समय उसे आपका IP address मिलता है), और ऊपर बताए आवाज़ कनेक्शन सर्वर। क़ानून के कहने पर हम जानकारी दे सकते हैं।',
    ]],
    ['आपके विकल्प और डेटा हटाना', [
      'आप मेन्यू में बारी की सूचना बंद कर सकते हैं, और ब्राउज़र या फ़ोन की सेटिंग में सारी सूचनाएँ रोक सकते हैं। ऐप में दोस्त हटाए जा सकते हैं।',
      `अपने डेटा की कॉपी, सुधार या उसे हटाने के लिए ${CONTACT_EMAIL} पर लिखें, या मेन्यू में सहायता का इस्तेमाल करें। अपना नाम और फ़्रेंड कोड बताएँ ताकि हम आपका रिकॉर्ड ढूँढ सकें। हम 30 दिन के भीतर अनुरोध पूरा करने की कोशिश करते हैं। दुरुपयोग से निपटने या क़ानून मानने के लिए कुछ रिकॉर्ड ज़्यादा समय तक रखे जा सकते हैं।`,
    ]],
    ['बच्चे', [
      'यह ऐप 13 साल या उससे बड़े लोगों के लिए है। 18 साल से कम उम्र वाले इसे सिर्फ़ माता-पिता या अभिभावक की अनुमति और निगरानी में इस्तेमाल करें। चैट, आवाज़ और सार्वजनिक रूम में आप दूसरे लोगों से मिलते हैं। रूम बनाते समय चैट बंद की जा सकती है, या निजी रूम बनाया जा सकता है। अगर आपको लगता है कि किसी बच्चे ने बिना अनुमति हमें जानकारी दी है, तो हमें बताएँ, हम उसे हटा देंगे।',
    ]],
    ['ऐप इस्तेमाल करने के नियम', [
      'शालीन रहें। गाली, अश्लील, नफ़रत भरे, ग़ैरक़ानूनी या नुक़सान पहुँचाने वाले नाम, संदेश या खेल का टेक्स्ट न लिखें। किसी और का रूप न धरें, धोखा न करें, ऑटोमेटेड टूल न चलाएँ और सेवा को बिगाड़ने या उसमें सेंध लगाने की कोशिश न करें। नियम तोड़ने वालों को हम म्यूट, बाहर या ब्लॉक कर सकते हैं।',
      'क्विक मैच में अगर कुछ सेकंड तक कोई खिलाड़ी न मिले, तो खाली सीट पर कंप्यूटर खिलाड़ी बैठ सकता है, और वह आम खिलाड़ी जैसे नाम से दिख सकता है।',
    ]],
    ['न पैसा, न जुआ', [
      'खेल सिर्फ़ मनोरंजन के लिए हैं। असली पैसे का खेल, सट्टा, दाँव या नकद इनाम नहीं है। अंक, सिक्के, जीत और लीडरबोर्ड के स्थान की कोई पैसे वाली क़ीमत नहीं है, और इन्हें ख़रीदा, बेचा या बदला नहीं जा सकता।',
    ]],
    ['स्वामित्व', [
      `ऐप, उसका कोड, डिज़ाइन और चित्र ${DEVELOPER} के हैं, सिवाय उन हिस्सों के जो अपने लाइसेंस पर इस्तेमाल हुए हैं। लिखित अनुमति के बिना इनकी कॉपी या वितरण न करें।`,
    ]],
    ['सेवा और ज़िम्मेदारी', [
      'ऐप जैसा है और जब उपलब्ध है, उसी रूप में, बिना किसी वारंटी के दिया जाता है। गड़बड़ी, रखरखाव या ब्राउज़र स्टोरेज मिटने से रूम, स्कोर और प्रगति खो सकते हैं। क़ानून जहाँ तक अनुमति देता है, ऐप के इस्तेमाल से हुए अप्रत्यक्ष या परिणामी नुक़सान के लिए डेवलपर ज़िम्मेदार नहीं है। यहाँ लिखी कोई बात उन अधिकारों को कम नहीं करती जिन्हें क़ानून कम नहीं करने देता।',
    ]],
    ['बदलाव, क़ानून और संपर्क', [
      'हम यह पेज बदल सकते हैं। लागू होने की तारीख से नया वर्ज़न पता चलता है, और ऐप इस्तेमाल करते रहने का मतलब है कि आप उसे मानते हैं।',
      `ये नियम भारत के क़ानून के अधीन हैं। सवाल, शिकायत या क़ानूनी नोटिस के लिए ${CONTACT_EMAIL} पर लिखें। अंग्रेज़ी और हिंदी पाठ में अंतर हो, तो अंग्रेज़ी पाठ मान्य होगा।`,
    ]],
  ],
};

// Without a contact email the text points to Support in the menu instead.
const NO_EMAIL = [
  ['write to {{CONTACT_EMAIL}}, or use Support in the menu', 'use Support in the menu'],
  ['write to {{CONTACT_EMAIL}}.', 'use Support in the menu.'],
  ['{{CONTACT_EMAIL}} पर लिखें, या मेन्यू में सहायता का इस्तेमाल करें', 'मेन्यू में सहायता का इस्तेमाल करें'],
  ['{{CONTACT_EMAIL}} पर लिखें।', 'मेन्यू में सहायता का इस्तेमाल करें।'],
];

function fillText(text, email, domain) {
  let t = text;
  if (!email) for (const [from, to] of NO_EMAIL) t = t.split(from).join(to);
  return t.split('{{CONTACT_EMAIL}}').join(email).split('{{DOMAIN}}').join(domain);
}

export default function LegalContent() {
  const lang = useLang() === 'hi' ? 'hi' : 'en';
  const { contactEmail } = useSiteSettings();
  const domain = typeof window !== 'undefined' ? window.location.host : '';
  const f = (t) => fillText(t, contactEmail, domain);
  const c = lang === 'hi' ? HI : EN;
  return (
    <div className="legal-content-body" lang={lang}>
      <div className="legal-intro-banner">
        <span className="legal-badge">{c.badge}</span>
        <h2 className="legal-intro-title">{c.title}</h2>
        <p className="legal-intro-subtitle">
          {c.effective} <strong>{DEVELOPER}</strong>
        </p>
      </div>

      {c.sections.map(([heading, body], i) => (
        <section className="legal-section" key={heading}>
          <div className="legal-section-header">
            <span className="legal-section-num">{i + 1}</span>
            <h3>{heading}</h3>
          </div>
          {body.map((block) => (Array.isArray(block) ? (
            <ul className="legal-bullets" key={block[0]}>
              {block.map((item) => <li key={item}>{f(item)}</li>)}
            </ul>
          ) : <p key={block}>{f(block)}</p>))}
        </section>
      ))}
    </div>
  );
}
