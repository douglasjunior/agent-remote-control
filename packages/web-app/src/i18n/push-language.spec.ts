import { afterEach, describe, expect, it } from '@rstest/core';

import { initializeI18n } from './i18n.js';
import { PUSH_LANGUAGE_CACHE, PUSH_LANGUAGE_KEY, rememberLanguageForPush } from './push-language.js';


function stubCaches(open: (name: string) => Promise<{ put(key: string, response: Response): Promise<void> }>) {
  rs.stubGlobal('caches', { open });
}

describe('rememberLanguageForPush', () => {
  afterEach(() => {
    rs.unstubAllGlobals();
  });

  it('should keep the language in the cache the service worker reads', async () => {
    const saved: Record<string, string> = {};
    const names: string[] = [];
    stubCaches(async (name) => {
      names.push(name);
      return { put: async (key, response) => void (saved[key] = await response.text()) };
    });

    await rememberLanguageForPush('pt');

    expect(names).toEqual([PUSH_LANGUAGE_CACHE]);
    expect(saved).toEqual({ [PUSH_LANGUAGE_KEY]: 'pt' });
  });

  it('should keep it every time the interface language is set', async () => {
    const saved: string[] = [];
    stubCaches(async () => ({ put: async (_key, response) => void saved.push(await response.text()) }));

    initializeI18n('es');

    await rs.waitFor(() => expect(saved).toEqual(['es']));
  });

  it('should do nothing without the Cache API, and survive a cache that refuses', async () => {
    await expect(rememberLanguageForPush('pt')).resolves.toBeUndefined();
    stubCaches(async () => {
      throw new Error('denied');
    });

    await expect(rememberLanguageForPush('pt')).resolves.toBeUndefined();
  });
});
