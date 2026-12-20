import { buildArtifact } from '../../artifacts/testing/artifact.fixture.js';
import { createArtifactsService } from '../../artifacts/testing/artifacts-service.fixture.js';
import { StubProjectPreviewPort, StubProjectVariablesPort } from '../../projects/testing/stub-project-ports.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileFingerprintPort } from '../../workspace/testing/stub-file-fingerprint.port.js';
import { StubTaskFoldersPort } from '../../workspace/testing/stub-task-folders.port.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import { PreviewOutputService } from '../services/preview-output.service.js';
import { PreviewRunsService } from '../services/preview-runs.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';
import { PreviewVariablesService } from '../services/preview-variables.service.js';
import { ChoosePreviewUseCase } from '../use-cases/choose-preview.use-case.js';
import { IssuePreviewTicketUseCase } from '../use-cases/issue-preview-ticket.use-case.js';
import { ListPreviewChoicesUseCase } from '../use-cases/list-preview-choices.use-case.js';
import { ListPreviewTasksUseCase } from '../use-cases/list-preview-tasks.use-case.js';
import { OpenPreviewUseCase } from '../use-cases/open-preview.use-case.js';
import { ShowPreviewUseCase } from '../use-cases/show-preview.use-case.js';
import { StartPreviewUseCase } from '../use-cases/start-preview.use-case.js';
import { WatchPreviewOutputUseCase } from '../use-cases/watch-preview-output.use-case.js';

import {
  StubPreviewBundlePort,
  StubPreviewChoicePort,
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
  const projectPreviews = new StubProjectPreviewPort();
  const variablesPort = new StubProjectVariablesPort(projectPreviews);
  const workspace = new StubWorkspacePort(folders);
  const taskFolders = new StubTaskFoldersPort();
  const fingerprints = new StubFileFingerprintPort();
  const focusNotifier = new StubPreviewFocusNotifierPort();
  const reloadNotifier = new StubPreviewReloadNotifierPort();
  const choices = new StubPreviewChoicePort();
  const { service: artifacts } = createArtifactsService({
    conversationId: PREVIEW_CONVERSATION,
    initial: [
      buildArtifact({ id: 'F-1', type: 'feature', projectNames: ['shop'] }),
      buildArtifact({ id: 'T-1', parentId: 'F-1', projectName: 'shop' }),
      buildArtifact({ id: 'T-2', parentId: 'F-1', projectName: 'shop' }),
    ],
  });
  taskFolders.existing.add(taskFolders.resolvePath(PREVIEW_CONVERSATION, 'T-1'));
  const outputs = new PreviewOutputService();
  const runs = new PreviewRunsService(processes, network, proxies, bundles, runtimeSettings, fingerprints, outputs, new PreviewVariablesService(variablesPort));
  const targets = new PreviewTargetService(workspace, projectPreviews, artifacts, taskFolders);
  const start = new StartPreviewUseCase(targets, runs);
  return {
    processes,
    network,
    proxies,
    bundles,
    runtimeSettings,
    projectPreviews,
    variablesPort,
    workspace,
    taskFolders,
    fingerprints,
    focusNotifier,
    reloadNotifier,
    choices,
    outputs,
    runs,
    targets,
    start,
    show: new ShowPreviewUseCase(targets, runs, start, focusNotifier, choices, outputs),
    open: new OpenPreviewUseCase(targets, runs, start),
    listTasks: new ListPreviewTasksUseCase(targets),
    listChoices: new ListPreviewChoicesUseCase(choices),
    choose: new ChoosePreviewUseCase(targets, choices),
    issueTicket: new IssuePreviewTicketUseCase(targets, runs),
    watchOutput: new WatchPreviewOutputUseCase(targets, outputs),
  };
}
