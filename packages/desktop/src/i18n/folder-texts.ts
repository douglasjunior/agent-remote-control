import type { DesktopFolderProblem, DesktopFolderWarning } from '@agent-remote-control/protocol/desktop-api';

import type { Translate } from './translator.js';


/** Why a folder cannot hold the projects, written for a native dialog. */
export function folderProblemText(problem: DesktopFolderProblem, t: Translate): string {
  switch (problem) {
    case 'notAbsolute':
      return t('folderProblems.notAbsolute');
    case 'systemFolder':
      return t('folderProblems.systemFolder');
    case 'insideApp':
      return t('folderProblems.insideApp');
    case 'notWritable':
      return t('folderProblems.notWritable');
  }
}

/** What is worth knowing before using a folder anyway, written for a native dialog. */
export function folderWarningText(warning: DesktopFolderWarning, t: Translate): string {
  switch (warning) {
    case 'cloudSynced':
      return t('folderWarnings.cloudSynced');
    case 'longPath':
      return t('folderWarnings.longPath');
  }
}
