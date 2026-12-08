import 'i18next';

import type { DesktopTexts } from './locales/en.js';


declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'desktop';
    resources: { desktop: DesktopTexts };
  }
}
