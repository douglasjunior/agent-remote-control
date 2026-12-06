import { i18n } from '../i18n/i18n.js';


export type MarkId = 'ceo' | 'po' | 'ux' | 'lead' | 'dev' | 'review' | 'qa' | 'git' | 'it' | 'generic';

export interface AgentIdentity {
  /** Which glyph `AgentMark` draws. */
  readonly mark: MarkId;
  readonly label: string;
  readonly tagline: string;
  /** Where the role sits in the production line, from idea to shipped. */
  readonly stage: string;
  /** What the role is for, in plain words. */
  readonly responsibility: string;
  readonly example: string;
  /** A CSS color: a theme token for known roles, a hue derived from the role for the others. */
  readonly color: string;
}

const KNOWN_IDENTITIES: Readonly<Record<string, { readonly mark: MarkId; readonly color: string; readonly text: () => Omit<AgentIdentity, 'mark' | 'color'> }>> = {
  CEO: {
    mark: 'ceo',
    color: 'var(--agent-ceo)',
    text: () => ({
      label: i18n.t('agents.ceo.label'),
      tagline: i18n.t('agents.ceo.tagline'),
      stage: i18n.t('agents.ceo.stage'),
      responsibility: i18n.t('agents.ceo.responsibility'),
      example: i18n.t('agents.ceo.example'),
    }),
  },
  PRODUCT_OWNER: {
    mark: 'po',
    color: 'var(--agent-product-owner)',
    text: () => ({
      label: i18n.t('agents.productOwner.label'),
      tagline: i18n.t('agents.productOwner.tagline'),
      stage: i18n.t('agents.productOwner.stage'),
      responsibility: i18n.t('agents.productOwner.responsibility'),
      example: i18n.t('agents.productOwner.example'),
    }),
  },
  UX_DESIGNER: {
    mark: 'ux',
    color: 'var(--agent-ux-designer)',
    text: () => ({
      label: i18n.t('agents.uxDesigner.label'),
      tagline: i18n.t('agents.uxDesigner.tagline'),
      stage: i18n.t('agents.uxDesigner.stage'),
      responsibility: i18n.t('agents.uxDesigner.responsibility'),
      example: i18n.t('agents.uxDesigner.example'),
    }),
  },
  TECH_LEAD: {
    mark: 'lead',
    color: 'var(--agent-tech-lead)',
    text: () => ({
      label: i18n.t('agents.techLead.label'),
      tagline: i18n.t('agents.techLead.tagline'),
      stage: i18n.t('agents.techLead.stage'),
      responsibility: i18n.t('agents.techLead.responsibility'),
      example: i18n.t('agents.techLead.example'),
    }),
  },
  DEVELOPER: {
    mark: 'dev',
    color: 'var(--agent-developer)',
    text: () => ({
      label: i18n.t('agents.developer.label'),
      tagline: i18n.t('agents.developer.tagline'),
      stage: i18n.t('agents.developer.stage'),
      responsibility: i18n.t('agents.developer.responsibility'),
      example: i18n.t('agents.developer.example'),
    }),
  },
  CODE_REVIEWER: {
    mark: 'review',
    color: 'var(--agent-code-reviewer)',
    text: () => ({
      label: i18n.t('agents.codeReviewer.label'),
      tagline: i18n.t('agents.codeReviewer.tagline'),
      stage: i18n.t('agents.codeReviewer.stage'),
      responsibility: i18n.t('agents.codeReviewer.responsibility'),
      example: i18n.t('agents.codeReviewer.example'),
    }),
  },
  QA: {
    mark: 'qa',
    color: 'var(--agent-qa)',
    text: () => ({
      label: i18n.t('agents.qa.label'),
      tagline: i18n.t('agents.qa.tagline'),
      stage: i18n.t('agents.qa.stage'),
      responsibility: i18n.t('agents.qa.responsibility'),
      example: i18n.t('agents.qa.example'),
    }),
  },
  GIT_OPS: {
    mark: 'git',
    color: 'var(--agent-git-ops)',
    text: () => ({
      label: i18n.t('agents.gitOps.label'),
      tagline: i18n.t('agents.gitOps.tagline'),
      stage: i18n.t('agents.gitOps.stage'),
      responsibility: i18n.t('agents.gitOps.responsibility'),
      example: i18n.t('agents.gitOps.example'),
    }),
  },
  IT_SUPPORT: {
    mark: 'it',
    color: 'var(--agent-it-support)',
    text: () => ({
      label: i18n.t('agents.itSupport.label'),
      tagline: i18n.t('agents.itSupport.tagline'),
      stage: i18n.t('agents.itSupport.stage'),
      responsibility: i18n.t('agents.itSupport.responsibility'),
      example: i18n.t('agents.itSupport.example'),
    }),
  },
};

/** Order in which the team is presented. */
export const TEAM_ROLES: readonly string[] = Object.keys(KNOWN_IDENTITIES);

function hueOf(role: string) {
  let hash = 0;
  for (const char of role) {
    hash = (hash * 31 + char.charCodeAt(0)) % 360;
  }
  return hash;
}

/** The identity of a role in the active language; a role the app does not know takes the name the server gave it. */
export function agentIdentity(role: string, roleName?: string): AgentIdentity {
  const known = KNOWN_IDENTITIES[role];
  if (known) {
    return { mark: known.mark, color: known.color, ...known.text() };
  }
  return {
    mark: 'generic',
    label: roleName ?? role,
    tagline: i18n.t('agents.generic.tagline'),
    stage: i18n.t('agents.generic.stage'),
    responsibility: i18n.t('agents.generic.responsibility'),
    example: i18n.t('agents.generic.example'),
    color: `oklch(0.62 0.15 ${hueOf(role)})`,
  };
}
