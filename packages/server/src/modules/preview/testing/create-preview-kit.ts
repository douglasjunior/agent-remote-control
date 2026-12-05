import { buildArtifact } from '../../artifacts/testing/artifact.fixture.js';
import { createArtifactsService } from '../../artifacts/testing/artifacts-service.fixture.js';
import { StubProjectSettingsPort } from '../../projects/testing/stub-project-ports.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFolderWatchPort } from '../../workspace/testing/stub-folder-watch.port.js';
import { StubTaskFoldersPort } from '../../workspace/testing/stub-task-folders.port.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import { PreviewSessionsService } from '../services/preview-sessions.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';
import { IssuePreviewTicketUseCase } from '../use-cases/issue-preview-ticket.use-case.js';
import { ListPreviewTasksUseCase } from '../use-cases/list-preview-tasks.use-case.js';
import { OpenPreviewUseCase } from '../use-cases/open-preview.use-case.js';
import { ShowPreviewUseCase } from '../use-cases/show-preview.use-case.js';
import { StartPreviewUseCase } from '../use-cases/start-preview.use-case.js';

import {
  StubPreviewBundlePort,
  StubPreviewFocusNotifierPort,
  StubPreviewNetworkPort,
  StubPreviewProcessPort,
  StubPreviewReloadNotifierPort,
} from './stub-preview-ports.js';
import { StubPreviewProxyPort } from './stub-preview-proxy.js';


export const PREVIEW_CONVERSATION = 'web-1';

/**
 * The preview module wired over stubs: a workspace with the given project folders, a board with tasks `T-1` (of `shop`,
 * its folder prepared) and `T-2` (of `shop`, no folder yet), and the use cases on top.
 */
export function createPreviewKit(folders: readonly string[] = ['shop', 'notes']) {
  const processes = new StubPreviewProcessPort();
  const network = new StubPreviewNetworkPort();
  const proxies = new StubPreviewProxyPort();
  const bundles = new StubPreviewBundlePort();
  const runtimeSettings = new StubRuntimeSettings();
  const projectSettings = new StubProjectSettingsPort();
  const workspace = new StubWorkspacePort(folders);
  const taskFolders = new StubTaskFoldersPort();
  const folderWatch = new StubFolderWatchPort();
  const focusNotifier = new StubPreviewFocusNotifierPort();
  const reloadNotifier = new StubPreviewReloadNotifierPort();
  const { service: artifacts } = createArtifactsService({
    conversationId: PREVIEW_CONVERSATION,
    initial: [
      buildArtifact({ id: 'F-1', type: 'feature', projectNames: ['shop'] }),
      buildArtifact({ id: 'T-1', parentId: 'F-1', projectName: 'shop' }),
      buildArtifact({ id: 'T-2', parentId: 'F-1', projectName: 'shop' }),
    ],
  });
  taskFolders.existing.add(taskFolders.resolvePath(PREVIEW_CONVERSATION, 'T-1'));
  const sessions = new PreviewSessionsService(processes, network, proxies, bundles, runtimeSettings, folderWatch);
  const targets = new PreviewTargetService(workspace, projectSettings, artifacts, taskFolders);
  const start = new StartPreviewUseCase(targets, sessions);
  return {
    processes,
    network,
    proxies,
    bundles,
    runtimeSettings,
    projectSettings,
    workspace,
    taskFolders,
    folderWatch,
    focusNotifier,
    reloadNotifier,
    sessions,
    targets,
    start,
    show: new ShowPreviewUseCase(targets, sessions, start, focusNotifier),
    open: new OpenPreviewUseCase(targets, sessions, start),
    listTasks: new ListPreviewTasksUseCase(targets),
    issueTicket: new IssuePreviewTicketUseCase(targets, sessions),
  };
}
