// The app's name. A rename is one edit here (the i18n brand string and the share cards read it).
export const APP_NAME = { en: 'Khel Mandi', hi: 'खेल मंडी' };
export const appName = (lang) => APP_NAME[lang] || APP_NAME.en;
