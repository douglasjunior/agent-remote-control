import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';

import { i18n } from '../i18n/i18n.js';


const TOOL_PATTERNS: readonly (readonly [RegExp, () => string])[] = [
  [/\b(test|tests|vitest|jest|pytest|spec)\b/i, () => i18n.t('toolLabel.tests')],
  [/\b(git|commit|push|pull|rebase|merge|checkout|branch)\b/i, () => i18n.t('toolLabel.git')],
  [/\b(grep|search|find|glob|ls|list|tree)\b/i, () => i18n.t('toolLabel.search')],
  [/\b(edit|write|patch|apply|create|update|replace|rewrite)\b/i, () => i18n.t('toolLabel.edit')],
  [/\b(read|cat|view|open|head|tail)\b/i, () => i18n.t('toolLabel.read')],
  [/\b(install|build|lint|compile|tsc|pnpm|npm|yarn|make)\b/i, () => i18n.t('toolLabel.project')],
  [/\b(fetch|curl|http|web)\b/i, () => i18n.t('toolLabel.online')],
  [/\b(bash|shell|run|exec|command)\b/i, () => i18n.t('toolLabel.command')],
];

/** What a tool call means in plain words; the title itself when nothing matches. */
export function toolLabel(title: string): string {
  return TOOL_PATTERNS.find(([pattern]) => pattern.test(title))?.[1]() ?? title;
}

/** What reading or writing a skill means in plain words. */
export function skillLabel(action: 'read' | 'write'): string {
  return action === 'read' ? i18n.t('toolLabel.skillRead') : i18n.t('toolLabel.skillWrite');
}

/** What a step of an agent says it is doing, in plain words. */
export function stepLabel(step: Extract<ConversationEntry, { type: 'thought' | 'tool' | 'skill' }>): string {
  if (step.type === 'tool') {
    return toolLabel(step.title);
  }
  return step.type === 'skill' ? skillLabel(step.action) : i18n.t('toolLabel.thinking');
}
