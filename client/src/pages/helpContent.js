// The Help page text (from docs/store/faq.md), one row per question. {app} and {site} are filled in
// by HelpPage.jsx. Kept here, not in i18n/en.js, so it loads only with the page.
export const HELP = {
  en: [
    { topic: 'Install', items: [
      ['How do I install the app?', 'Open the menu and tap Install app. If it is not there, use your browser menu and choose Install app or Add to Home screen.'],
      ['How do I add it on iPhone or iPad?', 'Open {site} in Safari, tap Share, then Add to Home Screen.']
    ] },
    { topic: 'Notifications', items: [
      ['How do I turn alerts on or off?', 'Open the menu. Turn alerts covers your turn, rematches and friends. Announcements and tips covers news from {app}. To stop all notifications, block them for {app} in your browser or phone settings.'],
      ['Why are no alerts arriving?', 'Check that notifications are allowed, that battery saving is not stopping the browser, and on iPhone that the app is added to the home screen.']
    ] },
    { topic: 'Sound', items: [
      ['How do I change sound?', 'Use the sound button at the top for music, effects and effects volume. Vibration is in the menu under Settings.'],
      ['I hear nothing.', 'Check the phone volume and silent mode, then tap the screen once. Browsers play sound only after a tap.']
    ] },
    { topic: 'Network', items: [
      ['The game is slow or will not load.', 'Check your connection, switch between mobile data and Wi-Fi, then reload.'],
      ['Voice does not connect.', 'Some networks block direct voice. Try another network, or use chat.'],
      ['I got disconnected. Is my seat lost?', 'Open the app again on the same device and browser. It tries to take you back to your room. If you stay away too long, or the room has closed, start or join another room.']
    ] },
    { topic: 'Players', items: [
      ['Can I play alone?', 'Yes. Choose to play against the computer and pick a level.'],
      ['Are quick match opponents always people?', 'No. If nobody is available within a few seconds, a computer player may take the seat and may show an ordinary name.'],
      ['How do I report someone?', 'In a Bingo room, tap the flag by the player’s name. In other games, open the menu, choose Support and feedback, and give the room code, the player’s name and what happened. The room host can also turn chat off.']
    ] },
    { topic: 'Data and money', items: [
      ['How do I delete my data?', 'Use Support and feedback in the menu, with your display name and friend code. We aim to finish within 30 days. Clearing site data removes only what is on your device.'],
      ['Does anything cost money?', 'No. There are no purchases, ads or real-money play. Points and coins have no money value.']
    ] }
  ],
  hi: [
    { topic: 'इंस्टॉल', items: [
      ['ऐप कैसे इंस्टॉल करें?', 'मेन्यू खोलें और "ऐप इंस्टॉल करें" दबाएँ। अगर यह न दिखे, तो ब्राउज़र के मेन्यू से "ऐप इंस्टॉल करें" या "होम स्क्रीन पर जोड़ें" चुनें।'],
      ['iPhone या iPad पर कैसे जोड़ें?', 'Safari में {site} खोलें, Share दबाएँ, फिर "Add to Home Screen" चुनें।']
    ] },
    { topic: 'सूचनाएँ', items: [
      ['सूचनाएँ कैसे चालू या बंद करें?', 'मेन्यू खोलें। "बारी की सूचना" आपकी बारी, रीमैच और दोस्तों के लिए है। "घोषणाएँ और सुझाव" {app} की ख़बरों के लिए है। सारी सूचनाएँ रोकने के लिए ब्राउज़र या फ़ोन की सेटिंग में {app} की सूचनाएँ ब्लॉक करें।'],
      ['सूचना क्यों नहीं आ रही?', 'देखें कि अनुमति दी गई है और बैटरी सेवर ब्राउज़र को रोक नहीं रहा। iPhone पर ऐप होम स्क्रीन पर जुड़ा होना चाहिए।']
    ] },
    { topic: 'आवाज़', items: [
      ['आवाज़ कैसे बदलें?', 'ऊपर साउंड बटन से संगीत, साउंड इफ़ेक्ट और उनकी आवाज़ बदलें। वाइब्रेशन मेन्यू की सेटिंग्स में है।'],
      ['कुछ सुनाई नहीं दे रहा।', 'फ़ोन का वॉल्यूम और साइलेंट मोड देखें, फिर स्क्रीन पर एक बार टैप करें। ब्राउज़र टैप के बाद ही आवाज़ चलाते हैं।']
    ] },
    { topic: 'नेटवर्क', items: [
      ['खेल धीमा है या खुल नहीं रहा।', 'इंटरनेट जाँचें, मोबाइल डेटा और वाई-फ़ाई बदलकर देखें, फिर पेज दोबारा खोलें।'],
      ['आवाज़ नहीं जुड़ रही।', 'कुछ नेटवर्क सीधी आवाज़ रोकते हैं। दूसरा नेटवर्क आज़माएँ या चैट करें।'],
      ['कनेक्शन टूट गया, क्या मेरी सीट गई?', 'उसी डिवाइस और ब्राउज़र में ऐप फिर खोलें। यह आपको रूम में लौटाने की कोशिश करता है। बहुत देर दूर रहने या रूम बंद होने पर नया रूम बनाएँ या जुड़ें।']
    ] },
    { topic: 'खिलाड़ी', items: [
      ['क्या अकेले खेल सकते हैं?', 'हाँ। कंप्यूटर के ख़िलाफ़ खेलना चुनें और स्तर तय करें।'],
      ['क्या क्विक मैच में हमेशा असली लोग होते हैं?', 'नहीं। कुछ सेकंड में कोई न मिले तो कंप्यूटर खिलाड़ी सीट ले सकता है, और उसका नाम आम खिलाड़ी जैसा हो सकता है।'],
      ['किसी खिलाड़ी की शिकायत कैसे करें?', 'बिंगो रूम में खिलाड़ी के नाम के पास झंडे का बटन दबाएँ। दूसरे खेलों में मेन्यू से "सहायता और सुझाव" खोलें और रूम कोड, खिलाड़ी का नाम और घटना लिखें। मेज़बान चैट बंद भी कर सकता है।']
    ] },
    { topic: 'डेटा और पैसे', items: [
      ['अपना डेटा कैसे हटाएँ?', 'मेन्यू से "सहायता और सुझाव" खोलें और अपना नाम और फ़्रेंड कोड लिखें। हम 30 दिन में पूरा करने की कोशिश करते हैं। साइट डेटा मिटाने से सिर्फ़ आपके डिवाइस का डेटा हटता है।'],
      ['क्या कुछ पैसे का है?', 'नहीं। कोई ख़रीदारी, विज्ञापन या असली पैसे का खेल नहीं है। अंक और सिक्कों की कोई क़ीमत नहीं है।']
    ] }
  ]
};
