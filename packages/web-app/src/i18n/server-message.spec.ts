import { schemaMessage } from '@agent-remote-control/protocol/schema-message';
import { SERVER_MESSAGES, type MessageCode } from '@agent-remote-control/protocol/server-message';
import { SUPPORTED_LANGUAGES } from '@agent-remote-control/protocol/ui-language';
import { describe, expect, it } from '@rstest/core';

import { initializeI18n } from './i18n.js';
import { BUNDLED_RESOURCES } from './resources.js';
import { issueText, serverText } from './server-message.js';


const CODES = Object.keys(SERVER_MESSAGES) as MessageCode[];

/** Every placeholder of a code filled with a word that no text of the app contains, so a leftover or a missing one shows. */
function paramsOf(code: MessageCode): Record<string, string> {
  const names = [...SERVER_MESSAGES[code].matchAll(/\{\{(\w+)\}\}/g)].map(match => match[1]!);
  return Object.fromEntries(names.map(name => [name, `<${name}>`]));
}

function textAt(language: string, code: string): unknown {
  return code.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], BUNDLED_RESOURCES[language]!.messages);
}

describe('server message translations', () => {
  it.each(SUPPORTED_LANGUAGES)('should have a key for every code in %s, with the placeholders of the code', (language) => {
    for (const code of CODES) {
      const text = textAt(language, code);
      expect(typeof text, `${language}:${code}`).toBe('string');
      const placeholders = (text as string).match(/\{\{(\w+)\}\}/g)?.sort() ?? [];
      expect(placeholders, `${language}:${code}`).toEqual(SERVER_MESSAGES[code].match(/\{\{(\w+)\}\}/g)?.sort() ?? []);
    }
  });

  it('should keep the English texts the server writes as the English texts of the app', () => {
    for (const code of CODES) {
      expect(textAt('en', code), code).toBe(SERVER_MESSAGES[code]);
    }
  });

  it.each(SUPPORTED_LANGUAGES)('should translate every code in %s with its parameters filled in', (language) => {
    initializeI18n(language);
    for (const code of CODES) {
      const text = serverText('English', { code, params: paramsOf(code) });
      expect(text, `${language}:${code}`).not.toBe('English');
      expect(text, `${language}:${code}`).not.toContain('{{');
      expect(text, `${language}:${code}`).not.toBe(code);
    }
  });

  it('should show the English text of a message with no code or with a code this app does not know', () => {
    initializeI18n('pt');

    expect(serverText('Unknown squad')).toBe('Unknown squad');
    expect(serverText('Something new', { code: 'newer.code', params: { id: 'x' } })).toBe('Something new');
    expect(serverText('Prototype', { code: 'toString' })).toBe('Prototype');
  });

  it('should translate a message with its parameters, and the board words it names', () => {
    initializeI18n('pt');

    expect(serverText('Unknown artifact "T-1".', { code: 'artifact.unknown', params: { id: 'T-1' } })).toBe('Artefato "T-1" desconhecido.');
    expect(serverText('x', { code: 'artifact.parentWrongType', params: { type: 'task', allowed: 'feature', parentId: 'T-1', parentType: 'task' } }))
      .toBe('Uma tarefa fica sob uma funcionalidade, e T-1 é uma tarefa.');
    expect(serverText('x', { code: 'artifact.history.statusChangedAnd', params: { from: 'backlog', to: 'in_progress', fields: 'depends on, section:overview, other' } }))
      .toBe('Status Backlog → Em andamento; atualizou depende de, section:overview, other');
    expect(serverText('x', { code: 'artifact.claimHeld', params: { field: 'status', id: 'T-1', project: 'shop' } }))
      .toContain('o campo status de T-1');
  });

  it('should translate the detail of a message that carries the code of its own', () => {
    initializeI18n('es');

    expect(serverText('x', { code: 'settings.workspaceFolder', params: { detail: 'English', detailCode: 'settings.folder.system' } }))
      .toBe('WORKSPACE_DIR: Esta es una carpeta del sistema. Elige una carpeta tuya, como una dentro de tu carpeta personal');
    expect(serverText('x', { code: 'settings.invalid', params: { key: 'PORT', detail: 'English', detailCode: 'settings.schema.atMost', max: 5 } })).toBe('PORT: Usa como máximo 5');
    expect(serverText('x', { code: 'settings.invalid', params: { key: 'PORT', detail: 'Too small', detailCode: 'nothing' } })).toBe('PORT: Too small');
    expect(serverText('x', { code: 'settings.invalid', params: { key: 'PORT', detail: 'Too small' } })).toBe('PORT: Too small');
  });

  it('should translate the message of a failed schema check and leave one zod wrote as it is', () => {
    initializeI18n('pt');

    expect(issueText(schemaMessage('settings.schema.port'))).toBe('Use uma porta de 1 a 65535');
    expect(issueText(schemaMessage('settings.schema.atMost', { max: 100 }))).toBe('Use no máximo 100');
    expect(issueText('Invalid input')).toBe('Invalid input');
  });

  it('should leave the types and statuses it does not know as the server wrote them', () => {
    initializeI18n('pt');

    expect(serverText('x', { code: 'artifact.history.created', params: { type: 'epic', title: 'Cart' } })).toBe('Criou a epic "Cart"');
  });
});
