import 'i18next';
import en from './locales/en.json';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    /*
     * i18next 27 turned this on by default; keys are chosen at runtime (`t(a ? KeyA : KeyB)`)
     * and `t` is passed to libs as a plain `(key, params) => string`, which it rejects.
     */
    strictInterpolationChecks: false;
    resources: {
      translation: typeof en;
    };
  }
}
