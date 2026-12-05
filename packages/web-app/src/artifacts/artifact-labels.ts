import type { ArtifactSection, ArtifactStatus, ArtifactType, RefinementKind, RefinementState } from '@agent-remote-control/protocol/artifact';
import { useTranslation } from 'react-i18next';

import english from '../locales/en/board.json';


/** The status names in English, for the text a status change sends to an agent. */
export const ENGLISH_STATUS_LABELS: Readonly<Record<ArtifactStatus, string>> = english.statuses;

/** The color each status is drawn with, from the theme tokens the agents already use. */
export const STATUS_TONES: Readonly<Record<ArtifactStatus, string>> = {
  backlog: 'var(--muted-foreground)',
  ready: 'var(--agent-tech-lead)',
  in_progress: 'var(--agent-developer)',
  in_review: 'var(--agent-code-reviewer)',
  changes_requested: 'var(--attention)',
  approved: 'var(--good)',
  in_testing: 'var(--agent-qa)',
  tested: 'var(--good)',
  done: 'var(--good)',
  blocked: 'var(--destructive)',
  frozen: 'var(--frozen)',
  cancelled: 'var(--muted-foreground)',
};

/** Where the user can send a frozen task back to: every open status. */
export const UNFREEZE_STATUSES: readonly ArtifactStatus[] = ['backlog', 'ready', 'in_progress', 'in_review', 'changes_requested', 'approved', 'in_testing', 'tested', 'blocked'];

export type ArtifactLabels = {
  readonly types: Readonly<Record<ArtifactType, string>>;
  readonly statuses: Readonly<Record<ArtifactStatus, string>>;
  readonly sections: Readonly<Record<ArtifactSection, string>>;
  readonly refinementKinds: Readonly<Record<RefinementKind, string>>;
  readonly refinementStates: Readonly<Record<RefinementState, string>>;
};

/** The names of the artifact types, statuses, sections and refinements in the language of the interface. */
export function useArtifactLabels(): ArtifactLabels {
  const { t } = useTranslation('board');
  return {
    types: { feature: t('types.feature'), task: t('types.task') },
    statuses: {
      backlog: t('statuses.backlog'),
      ready: t('statuses.ready'),
      in_progress: t('statuses.in_progress'),
      in_review: t('statuses.in_review'),
      changes_requested: t('statuses.changes_requested'),
      approved: t('statuses.approved'),
      in_testing: t('statuses.in_testing'),
      tested: t('statuses.tested'),
      done: t('statuses.done'),
      blocked: t('statuses.blocked'),
      frozen: t('statuses.frozen'),
      cancelled: t('statuses.cancelled'),
    },
    sections: {
      overview: t('sections.overview'),
      user_stories: t('sections.user_stories'),
      scope: t('sections.scope'),
      business_rules: t('sections.business_rules'),
      flows: t('sections.flows'),
      acceptance_criteria: t('sections.acceptance_criteria'),
      test_cases: t('sections.test_cases'),
      glossary: t('sections.glossary'),
      pending_decisions: t('sections.pending_decisions'),
      open_questions: t('sections.open_questions'),
      ux_design: t('sections.ux_design'),
      technical_solution: t('sections.technical_solution'),
      implementation_notes: t('sections.implementation_notes'),
      review_findings: t('sections.review_findings'),
      test_report: t('sections.test_report'),
    },
    refinementKinds: { business: t('refinementKinds.business'), design: t('refinementKinds.design'), technical: t('refinementKinds.technical') },
    refinementStates: { pending: t('refinementStates.pending'), done: t('refinementStates.done'), skipped: t('refinementStates.skipped') },
  };
}
