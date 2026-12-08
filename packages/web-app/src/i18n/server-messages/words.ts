import { i18n } from '../i18n.js';


/** The words of the board that a server message names by their ids, in the language of the interface; an id these lists do not know stays as the server wrote it. */
const TYPES: Readonly<Record<string, () => string>> = {
  feature: () => i18n.t('types.feature', { ns: 'board' }),
  task: () => i18n.t('types.task', { ns: 'board' }),
};

const STATUSES: Readonly<Record<string, () => string>> = {
  backlog: () => i18n.t('statuses.backlog', { ns: 'board' }),
  ready: () => i18n.t('statuses.ready', { ns: 'board' }),
  in_progress: () => i18n.t('statuses.in_progress', { ns: 'board' }),
  in_review: () => i18n.t('statuses.in_review', { ns: 'board' }),
  changes_requested: () => i18n.t('statuses.changes_requested', { ns: 'board' }),
  approved: () => i18n.t('statuses.approved', { ns: 'board' }),
  in_testing: () => i18n.t('statuses.in_testing', { ns: 'board' }),
  tested: () => i18n.t('statuses.tested', { ns: 'board' }),
  done: () => i18n.t('statuses.done', { ns: 'board' }),
  blocked: () => i18n.t('statuses.blocked', { ns: 'board' }),
  frozen: () => i18n.t('statuses.frozen', { ns: 'board' }),
  cancelled: () => i18n.t('statuses.cancelled', { ns: 'board' }),
};

const FIELDS: Readonly<Record<string, () => string>> = {
  status: () => i18n.t('activity.fields.status', { ns: 'board' }),
  title: () => i18n.t('activity.fields.title', { ns: 'board' }),
  parent: () => i18n.t('activity.fields.parent', { ns: 'board' }),
  depends_on: () => i18n.t('activity.fields.depends_on', { ns: 'board' }),
  business_refinement: () => i18n.t('activity.fields.business_refinement', { ns: 'board' }),
  design_refinement: () => i18n.t('activity.fields.design_refinement', { ns: 'board' }),
  technical_refinement: () => i18n.t('activity.fields.technical_refinement', { ns: 'board' }),
  branch: () => i18n.t('activity.fields.branch', { ns: 'board' }),
  direct_commits: () => i18n.t('activity.fields.direct_commits', { ns: 'board' }),
  direct_claim: () => i18n.t('activity.fields.direct_claim', { ns: 'board' }),
  projects: () => i18n.t('activity.fields.projects', { ns: 'board' }),
  project: () => i18n.t('activity.fields.project', { ns: 'board' }),
  overview: () => i18n.t('sections.overview', { ns: 'board' }),
  user_stories: () => i18n.t('sections.user_stories', { ns: 'board' }),
  scope: () => i18n.t('sections.scope', { ns: 'board' }),
  business_rules: () => i18n.t('sections.business_rules', { ns: 'board' }),
  flows: () => i18n.t('sections.flows', { ns: 'board' }),
  acceptance_criteria: () => i18n.t('sections.acceptance_criteria', { ns: 'board' }),
  test_cases: () => i18n.t('sections.test_cases', { ns: 'board' }),
  glossary: () => i18n.t('sections.glossary', { ns: 'board' }),
  pending_decisions: () => i18n.t('sections.pending_decisions', { ns: 'board' }),
  open_questions: () => i18n.t('sections.open_questions', { ns: 'board' }),
  ux_design: () => i18n.t('sections.ux_design', { ns: 'board' }),
  technical_solution: () => i18n.t('sections.technical_solution', { ns: 'board' }),
  implementation_notes: () => i18n.t('sections.implementation_notes', { ns: 'board' }),
  review_findings: () => i18n.t('sections.review_findings', { ns: 'board' }),
  test_report: () => i18n.t('sections.test_report', { ns: 'board' }),
};

function word(words: Readonly<Record<string, () => string>>, id: string, lowercase: boolean): string {
  if (!Object.hasOwn(words, id)) {
    return id;
  }
  const text = words[id]();
  return lowercase ? text.toLocaleLowerCase(i18n.language) : text;
}

/** An artifact type, in the middle of a sentence. */
export const typeWord = (id: string): string => word(TYPES, id, true);

/** Several types joined by "or", as the server lists them. */
export const typesWord = (ids: string): string => ids.split(' or ').map(typeWord).join(' / ');

export const statusWord = (id: string): string => word(STATUSES, id, false);

/** A field of an artifact, as it appears in a history line: the server writes `depends on` for `depends_on`. */
export const fieldWord = (name: string): string => word(FIELDS, name.trim().replace(/ /g, '_'), true);

/** A list of fields as the server joins them with a comma. */
export const fieldsWord = (names: string): string => names.split(', ').map(fieldWord).join(', ');
