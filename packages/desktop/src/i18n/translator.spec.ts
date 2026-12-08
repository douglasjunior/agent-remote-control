import { describe, expect, it } from '@rstest/core';

import { en } from './locales/en.js';
import { es } from './locales/es.js';
import { pt } from './locales/pt.js';
import { Translator } from './translator.js';


/** The dotted path of every text. */
function keysOf(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) {
    return [prefix];
  }
  return Object.entries(value).flatMap(([key, child]) => keysOf(child, prefix ? `${prefix}.${key}` : key));
}

describe('Translator', () => {
  it('should speak the language it starts in', () => {
    const translator = new Translator('pt');
    expect(translator.language).toBe('pt');
    expect(translator.t('tray.quit')).toBe('Encerrar o ARC');
  });

  it('should interpolate parameters', () => {
    expect(new Translator('es').t('tray.restartToUpdate', { version: '1.2.0' })).toBe('Reiniciar para actualizar (1.2.0)');
  });

  it('should write the plural a count asks for', () => {
    const translator = new Translator('pt');

    expect(translator.t('dialogs.restartToUpdateDetail', { count: 1 })).toMatch(/^Há agentes trabalhando em 1 conversa,/);
    expect(translator.t('dialogs.restartToUpdateDetail', { count: 2 })).toMatch(/^Há agentes trabalhando em 2 conversas,/);
  });

  it('should switch language and tell the listeners', () => {
    const translator = new Translator('en');
    const changes: string[] = [];
    translator.onChange(language => changes.push(language));
    translator.setLanguage('es');
    translator.setLanguage('es');
    expect(translator.t('tray.quit')).toBe('Salir de ARC');
    expect(changes).toEqual(['es']);
  });

  it('should have every text in every language', () => {
    expect(keysOf(pt).sort()).toEqual(keysOf(en).sort());
    expect(keysOf(es).sort()).toEqual(keysOf(en).sort());
  });
});
