import 'i18next';

import type access from '../locales/en/access.json';
import type board from '../locales/en/board.json';
import type common from '../locales/en/common.json';
import type composer from '../locales/en/composer.json';
import type feed from '../locales/en/feed.json';
import type messages from '../locales/en/messages.json';
import type preview from '../locales/en/preview.json';
import type settings from '../locales/en/settings.json';
import type squads from '../locales/en/squads.json';


declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: {
      access: typeof access;
      board: typeof board;
      common: typeof common;
      composer: typeof composer;
      feed: typeof feed;
      messages: typeof messages;
      preview: typeof preview;
      settings: typeof settings;
      squads: typeof squads;
    };
  }
}
