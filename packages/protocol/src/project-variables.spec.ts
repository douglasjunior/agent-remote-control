import { describe, expect, it } from '@rstest/core';

import {
  compareVariableKeys,
  hasValue,
  MAX_VARIABLE_KEY_LENGTH,
  MAX_VARIABLE_VALUE_BYTES,
  MAX_VARIABLES_PER_SERVICE,
  MAX_VARIABLES_SAVE_BYTES,
  saveCommandBytes,
  saveTooLargeIssue,
  variableIssues,
  variableKeyProblem,
  variableValueProblem,
} from './project-variables.js';
import { messageOf, SERVER_MESSAGES } from './server-message.js';


describe('variableKeyProblem', () => {
  it.each(['API_KEY', '_x1', 'a', 'A'.repeat(MAX_VARIABLE_KEY_LENGTH)])('should accept %s', (key) => {
    expect(variableKeyProblem(key)).toBeNull();
  });

  it.each(['1BAD-KEY', '', 'A'.repeat(MAX_VARIABLE_KEY_LENGTH + 1), 'has space', 'ação'])('should refuse the malformed key %s', (key) => {
    expect(variableKeyProblem(key)).toBe('projectVariables.invalidKey');
  });

  it.each(['PORT', 'host', 'Pwd', 'ARC_X', 'arc_x', 'FORCE_COLOR', 'no_color', 'Browser'])('should refuse the reserved key %s', (key) => {
    expect(variableKeyProblem(key)).toBe('projectVariables.reservedKey');
  });
});

describe('variableValueProblem', () => {
  it('should accept a value of exactly the byte limit in ASCII and in multi-byte characters', () => {
    expect(variableValueProblem('a'.repeat(MAX_VARIABLE_VALUE_BYTES))).toBeNull();
    expect(variableValueProblem('é'.repeat(MAX_VARIABLE_VALUE_BYTES / 2))).toBeNull();
    expect(variableValueProblem('€'.repeat(Math.floor(MAX_VARIABLE_VALUE_BYTES / 3)) + 'a')).toBeNull();
  });

  it('should refuse a value one byte over the limit', () => {
    expect(variableValueProblem('a'.repeat(MAX_VARIABLE_VALUE_BYTES + 1))).toBe('projectVariables.valueTooLong');
    expect(variableValueProblem('é'.repeat(MAX_VARIABLE_VALUE_BYTES / 2) + 'a')).toBe('projectVariables.valueTooLong');
  });

  it.each(['a\u0000b', 'a\u0007b', 'a\u001Fb'])('should refuse a value with a control character', (value) => {
    expect(variableValueProblem(value)).toBe('projectVariables.controlCharacter');
  });

  it('should accept tab, line feed and carriage return', () => {
    expect(variableValueProblem('a\tb\nc\r\nd')).toBeNull();
  });

  it('should accept an empty value', () => {
    expect(variableValueProblem('')).toBeNull();
  });
});

describe('variableIssues', () => {
  it('should flag the second of two keys that differ only in case at its key path', () => {
    const issues = variableIssues([{ service: 'api', variables: [{ key: 'Token', value: '1' }, { key: 'TOKEN', value: '2' }] }]);

    expect(issues).toEqual([
      {
        path: ['services', 0, 'variables', 1, 'key'],
        reason: 'The key "TOKEN" is already in this service, ignoring case',
        code: 'projectVariables.duplicateKey',
        params: { key: 'TOKEN' },
      },
    ]);
  });

  it('should accept the same key in two services', () => {
    expect(variableIssues([
      { service: 'api', variables: [{ key: 'TOKEN', value: '1' }] },
      { service: 'admin', variables: [{ key: 'TOKEN', value: '2' }] },
    ])).toEqual([]);
  });

  it('should flag a service that holds more keys than the limit', () => {
    const variables = Array.from({ length: MAX_VARIABLES_PER_SERVICE + 1 }, (_unused, index) => ({ key: `KEY_${index}`, value: '' }));

    expect(variableIssues([{ service: 'api', variables }])).toEqual([{ path: ['services', 0], reason: 'A service has at most 64 keys', code: 'projectVariables.tooManyKeys', params: { max: MAX_VARIABLES_PER_SERVICE } }]);
    expect(variableIssues([{ service: 'api', variables: variables.slice(0, MAX_VARIABLES_PER_SERVICE) }])).toEqual([]);
  });

  it('should flag an invalid key, a reserved key, a long value and a control character on their own fields', () => {
    const issues = variableIssues([{ service: 'api', variables: [{ key: '1BAD', value: 'x' }, { key: 'PORT', value: 'x' }, { key: 'OK', value: 'a'.repeat(MAX_VARIABLE_VALUE_BYTES + 1) }, { key: 'OK2', value: 'a\u0000' }] }]);

    expect(issues.map(({ path, code }) => ({ path, code }))).toEqual([
      { path: ['services', 0, 'variables', 0, 'key'], code: 'projectVariables.invalidKey' },
      { path: ['services', 0, 'variables', 1, 'key'], code: 'projectVariables.reservedKey' },
      { path: ['services', 0, 'variables', 2, 'value'], code: 'projectVariables.valueTooLong' },
      { path: ['services', 0, 'variables', 3, 'value'], code: 'projectVariables.controlCharacter' },
    ]);
  });

  it('should name the malformed key in its issue, cut to the longest a key may be', () => {
    const [short, long] = variableIssues([{ service: 'api', variables: [{ key: '1BAD', value: '' }, { key: 'x'.repeat(MAX_VARIABLE_KEY_LENGTH + 50), value: '' }] }]);

    expect(short.params).toEqual({ key: '1BAD', max: MAX_VARIABLE_KEY_LENGTH });
    expect(long.params).toEqual({ key: 'x'.repeat(MAX_VARIABLE_KEY_LENGTH), max: MAX_VARIABLE_KEY_LENGTH });
    expect(short.reason).toContain('The key "1BAD" is not valid');
  });

  it('should give every issue an English reason, a code and its parameters', () => {
    const issues = variableIssues([{ service: 'api', variables: [{ key: '1BAD', value: 'x' }, { key: 'PORT', value: 'x' }, { key: 'A', value: 'a'.repeat(MAX_VARIABLE_VALUE_BYTES + 1) }, { key: 'B', value: '\u0000' }, { key: 'a', value: '' }, { key: 'A', value: '' }] }]);

    expect(issues.length).toBe(6);
    for (const issue of issues) {
      expect(issue.code).toBeDefined();
      expect(issue.reason).not.toContain('{{');
      expect(issue.reason).toBe(SERVER_MESSAGES[issue.code as keyof typeof SERVER_MESSAGES].replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(issue.params?.[name])));
    }
  });
});

describe('hasValue', () => {
  it('should say whether a value is not empty', () => {
    expect(hasValue('')).toBe(false);
    expect(hasValue(' ')).toBe(true);
    expect(hasValue('x')).toBe(true);
  });
});

describe('compareVariableKeys', () => {
  it('should order by ASCII-folded characters', () => {
    expect(compareVariableKeys('b', 'A')).toBeGreaterThan(0);
    expect(compareVariableKeys('A', 'b')).toBeLessThan(0);
    expect(compareVariableKeys('Token', 'TOKEN')).toBe(0);
  });

  it('should fold upper case to lower case before comparing, as SQLite NOCASE does', () => {
    expect(compareVariableKeys('A_B', 'AB')).toBeLessThan(0);
    expect(compareVariableKeys('_', 'Z')).toBeLessThan(0);
  });
});

describe('save size', () => {
  it('should count the UTF-8 bytes of the whole serialized command', () => {
    const command = { type: 'project.variables.save', requestId: 'r', project: 'shop', revision: '1', services: [{ service: 'api', variables: [{ key: 'K', value: 'é€' }] }] };

    expect(saveCommandBytes(command)).toBe(new TextEncoder().encode(JSON.stringify(command)).length);
    expect(saveCommandBytes(command)).toBe(JSON.stringify(command).length + 3);
  });

  it('should refuse a save only one byte over the limit', () => {
    expect(saveTooLargeIssue(MAX_VARIABLES_SAVE_BYTES)).toBeNull();
    expect(saveTooLargeIssue(MAX_VARIABLES_SAVE_BYTES + 1)).toEqual({
      path: [],
      reason: 'The variables take more than 192 KiB, which is the most a save holds',
      code: 'projectVariables.saveTooLarge',
      params: { max: 192 },
    });
  });
});

describe('variable messages', () => {
  it('should state every code in English with the placeholders its refusal fills', () => {
    expect(messageOf('projectVariables.invalidKey', { key: '1BAD', max: 128 }).text).toBe('The key "1BAD" is not valid: a key starts with a letter or an underscore, holds only letters, digits and underscores, and has at most 128 characters');
    expect(messageOf('projectVariables.reservedKey', { key: 'PORT' }).text).toBe('The key "PORT" is reserved by ARC');
    expect(messageOf('projectVariables.duplicateKey', { key: 'TOKEN' }).text).toBe('The key "TOKEN" is already in this service, ignoring case');
    expect(messageOf('projectVariables.valueTooLong', { max: 16384 }).text).toBe('A value has at most 16384 bytes');
    expect(messageOf('projectVariables.controlCharacter').text).toBe('A value cannot hold control characters other than tab and line breaks');
    expect(messageOf('projectVariables.tooManyKeys', { max: 64 }).text).toBe('A service has at most 64 keys');
    expect(messageOf('projectVariables.saveTooLarge', { max: 192 }).text).toBe('The variables take more than 192 KiB, which is the most a save holds');
    expect(messageOf('projectVariables.unknownService', { project: 'shop', service: 'api' }).text).toBe('Project "shop" has no service named "api"');
    expect(messageOf('projectVariables.noRecordedPreview', { project: 'shop' }).text).toBe('Project "shop" has no recorded preview');
  });
});
