import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { PROJECT_MESSAGES } from '@agent-remote-control/protocol/messages/project-messages';

import { i18n } from '../i18n.js';


/** The translation of each code of the project messages, from the `messages` namespace. */
export const PROJECT_TEXTS: Readonly<Record<keyof typeof PROJECT_MESSAGES, (params: MessageParams) => string>> = {
  'project.nameInvalid': params => i18n.t('project.nameInvalid', { ...params, ns: 'messages' }),
  'project.exists': params => i18n.t('project.exists', { ...params, ns: 'messages' }),
  'project.createFailed': params => i18n.t('project.createFailed', { ...params, ns: 'messages' }),
  'project.gitMissing': params => i18n.t('project.gitMissing', { ...params, ns: 'messages' }),
  'skill.notCustom': params => i18n.t('skill.notCustom', { ...params, ns: 'messages' }),
  'projectPreview.commandRequired': params => i18n.t('projectPreview.commandRequired', { ...params, ns: 'messages' }),
  'projectPreview.commandTooLong': params => i18n.t('projectPreview.commandTooLong', { ...params, ns: 'messages' }),
  'projectPreview.duplicateStepName': params => i18n.t('projectPreview.duplicateStepName', { ...params, ns: 'messages' }),
  'projectPreview.duplicateServiceName': params => i18n.t('projectPreview.duplicateServiceName', { ...params, ns: 'messages' }),
  'projectPreview.webNeedsPort': params => i18n.t('projectPreview.webNeedsPort', { ...params, ns: 'messages' }),
  'projectPreview.cleanupTakesNoPort': params => i18n.t('projectPreview.cleanupTakesNoPort', { ...params, ns: 'messages' }),
  'projectPreview.prepareTakesNoPort': params => i18n.t('projectPreview.prepareTakesNoPort', { ...params, ns: 'messages' }),
  'projectPreview.buildOnlyForWeb': params => i18n.t('projectPreview.buildOnlyForWeb', { ...params, ns: 'messages' }),
  'projectPreview.buildTakesNoPort': params => i18n.t('projectPreview.buildTakesNoPort', { ...params, ns: 'messages' }),
  'projectPreview.unknownDependency': params => i18n.t('projectPreview.unknownDependency', { ...params, ns: 'messages' }),
  'projectPreview.badPortReference': params => i18n.t('projectPreview.badPortReference', { ...params, ns: 'messages' }),
  'projectPreview.cycle': params => i18n.t('projectPreview.cycle', { ...params, ns: 'messages' }),
  'projectVariables.invalidKey': params => i18n.t('projectVariables.invalidKey', { ...params, ns: 'messages' }),
  'projectVariables.reservedKey': params => i18n.t('projectVariables.reservedKey', { ...params, ns: 'messages' }),
  'projectVariables.duplicateKey': params => i18n.t('projectVariables.duplicateKey', { ...params, ns: 'messages' }),
  'projectVariables.valueTooLong': params => i18n.t('projectVariables.valueTooLong', { ...params, ns: 'messages' }),
  'projectVariables.controlCharacter': params => i18n.t('projectVariables.controlCharacter', { ...params, ns: 'messages' }),
  'projectVariables.tooManyKeys': params => i18n.t('projectVariables.tooManyKeys', { ...params, ns: 'messages' }),
  'projectVariables.saveTooLarge': params => i18n.t('projectVariables.saveTooLarge', { ...params, ns: 'messages' }),
  'projectVariables.unknownService': params => i18n.t('projectVariables.unknownService', { ...params, ns: 'messages' }),
  'projectVariables.noRecordedPreview': params => i18n.t('projectVariables.noRecordedPreview', { ...params, ns: 'messages' }),
};
