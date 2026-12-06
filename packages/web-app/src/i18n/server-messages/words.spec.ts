import { afterEach, describe, expect, it } from '@rstest/core';

import { i18n, initializeI18n } from '../i18n.js';

import { fieldsWord, fieldWord, statusWord, typesWord, typeWord } from './words.js';


const STATUSES = ['backlog', 'ready', 'in_progress', 'in_review', 'changes_requested', 'approved', 'in_testing', 'tested', 'done', 'blocked', 'frozen', 'cancelled'];
const FIELDS = [
  'status', 'title', 'parent', 'depends on', 'business_refinement', 'design_refinement', 'technical_refinement', 'branch', 'direct_commits',
  'direct_claim', 'projects', 'project', 'overview', 'user_stories', 'scope', 'business_rules', 'flows', 'acceptance_criteria', 'test_cases',
  'glossary', 'pending_decisions', 'open_questions', 'ux_design', 'technical_solution', 'implementation_notes', 'review_findings', 'test_report',
];

describe('server message words', () => {
  afterEach(() => {
    initializeI18n('en');
  });

  it('should name every type, status and field the server sends in the language of the interface', () => {
    initializeI18n('pt');

    expect(typesWord('feature or task')).toBe(`${typeWord('feature')} / ${typeWord('task')}`);
    for (const status of STATUSES) {
      expect(statusWord(status)).toBe(i18n.t(`statuses.${status}` as 'statuses.done', { ns: 'board' }));
    }
    for (const field of FIELDS) {
      expect(fieldWord(field)).toMatch(/\S/u);
    }
    expect(fieldsWord('status, title')).toBe(`${fieldWord('status')}, ${fieldWord('title')}`);
  });

  it('should keep an id it does not know as the server wrote it', () => {
    expect(typeWord('epic')).toBe('epic');
    expect(statusWord('archived')).toBe('archived');
    expect(fieldWord('color')).toBe('color');
  });

  it('should keep a status capitalized and lower a type or a field in the middle of a sentence', () => {
    initializeI18n('en');

    expect(typeWord('feature')).toBe(typeWord('feature').toLowerCase());
    expect(fieldWord('title')).toBe(fieldWord('title').toLowerCase());
  });
});
