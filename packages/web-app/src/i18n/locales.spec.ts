import { SUPPORTED_LANGUAGES } from '@agent-remote-control/protocol/ui-language';
import { describe, expect, it } from '@rstest/core';

import { BUNDLED_RESOURCES } from './resources.js';


/** The dotted path of every text of a namespace. */
function keysOf(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) {
    return [prefix];
  }
  return Object.entries(value).flatMap(([key, child]) => keysOf(child, prefix ? `${prefix}.${key}` : key));
}

/** The `{{name}}` placeholders of a text, in order. */
function placeholdersOf(text: string): string[] {
  return [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map(match => match[1]!).sort();
}

function textAt(resource: unknown, path: string): string {
  return path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown>)[key], resource) as string;
}

const namespaces = Object.keys(BUNDLED_RESOURCES.en!);

describe('locales', () => {
  it('should ship every namespace in every language', () => {
    for (const language of SUPPORTED_LANGUAGES) {
      expect(Object.keys(BUNDLED_RESOURCES[language]!).sort()).toEqual([...namespaces].sort());
    }
  });

  it.each(namespaces)('should have the same keys and placeholders in every language: %s', (namespace) => {
    const english = BUNDLED_RESOURCES.en![namespace];
    const keys = keysOf(english).sort();
    for (const language of SUPPORTED_LANGUAGES) {
      const resource = BUNDLED_RESOURCES[language]![namespace];
      expect(keysOf(resource).sort(), `${language}/${namespace}`).toEqual(keys);
      for (const key of keys) {
        const text = textAt(resource, key);
        expect(typeof text, `${language}/${namespace}:${key}`).toBe('string');
        expect(text.length, `${language}/${namespace}:${key}`).toBeGreaterThan(0);
        expect(placeholdersOf(text), `${language}/${namespace}:${key}`).toEqual(placeholdersOf(textAt(english, key)));
      }
    }
  });
});
