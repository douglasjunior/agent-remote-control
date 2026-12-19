import { describe, expect, it } from '@rstest/core';

import { AgentRegistryService } from '../../agent-definitions/services/agent-registry.service.js';
import { TaskFlowService } from '../../artifacts/services/task-flow.service.js';
import { createArtifactsService } from '../../artifacts/testing/artifacts-service.fixture.js';
import { ConversationLogContextService } from '../../logging/services/conversation-log-context.service.js';
import { createPreviewKit } from '../../preview/testing/create-preview-kit.js';
import { StubProjectPreviewPort, StubProjectRepositoryPort, StubProjectSetupPort, StubProjectTemplatesPort, StubProjectVariablesPort } from '../../projects/testing/stub-project-ports.js';
import { AddVariableKeysUseCase } from '../../projects/use-cases/add-variable-keys.use-case.js';
import { CreateProjectFromTemplateUseCase } from '../../projects/use-cases/create-project-from-template.use-case.js';
import { ListVariableKeysUseCase } from '../../projects/use-cases/list-variable-keys.use-case.js';
import { ReadProjectPreviewUseCase } from '../../projects/use-cases/read-project-preview.use-case.js';
import { RecordProjectPreviewUseCase } from '../../projects/use-cases/record-project-preview.use-case.js';
import { StubGitAvailability } from '../../requirements/testing/stub-git-availability.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubProjectGitPort } from '../../workspace/testing/project-git.stub.js';
import { StubTaskFoldersPort } from '../../workspace/testing/stub-task-folders.port.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import { StubAgentPortFactory } from '../testing/stub-agent-port-factory.js';
import { StubAgentSkillsPort } from '../testing/stub-agent-skills.port.js';
import { StubAgentPort } from '../testing/stub-agent.port.js';
import { RunAgentRequestsUseCase } from '../use-cases/run-agent-requests.use-case.js';
import { RunAgentToolUseCase } from '../use-cases/run-agent-tool.use-case.js';
import { UndoDirectChangeUseCase } from '../use-cases/undo-direct-change.use-case.js';

import { AgentRequestParserService } from './agent-request-parser.service.js';
import { AgentToolCatalogService } from './agent-tool-catalog.service.js';
import { AgentToolRequestService } from './agent-tool-request.service.js';
import { AgentToolSessionsService } from './agent-tool-sessions.service.js';
import { AgentToolsService } from './agent-tools.service.js';
import { ArtifactPromptFormatterService } from './artifact-prompt-formatter.service.js';
import { ConversationRuntimeService } from './conversation-runtime.service.js';


function setup() {
  const registry = new AgentRegistryService();
  const skills = new StubAgentSkillsPort();
  const toolSessions = new AgentToolSessionsService();
  const workspace = new StubWorkspacePort(['my-app']);
  const projectPreviews = new StubProjectPreviewPort();
  const projects = new CreateProjectFromTemplateUseCase(workspace, new StubProjectTemplatesPort(), new StubProjectRepositoryPort(), projectPreviews, new StubProjectSetupPort(), new StubGitAvailability());
  const projectVariables = new StubProjectVariablesPort(projectPreviews);
  const previewKit = createPreviewKit(['my-app']);
  const artifacts = createArtifactsService({ conversationId: 'c1' }).service;
  const runtime = new ConversationRuntimeService(new StubAgentPortFactory(), toolSessions, new StubRuntimeSettings());
  const projectGit = new StubProjectGitPort();
  const requests = new RunAgentRequestsUseCase(
    artifacts,
    registry,
    new ArtifactPromptFormatterService(),
    skills,
    new AgentRequestParserService(),
    projects,
    new ReadProjectPreviewUseCase(workspace, projectPreviews),
    new RecordProjectPreviewUseCase(workspace, projectPreviews),
    previewKit.show,
    new UndoDirectChangeUseCase(artifacts, projectGit, runtime),
    new TaskFlowService(new StubTaskFoldersPort()),
    new ListVariableKeysUseCase(workspace, projectVariables),
    new AddVariableKeysUseCase(workspace, projectVariables),
  );
  const service = new AgentToolsService(
    toolSessions,
    new AgentToolCatalogService(registry, skills),
    new RunAgentToolUseCase(toolSessions, new AgentToolRequestService(), requests, new ConversationLogContextService()),
  );
  return { service, toolSessions };
}

describe('AgentToolsService', () => {
  it('should open tool sessions only once it is served, and describe and run them by credential', async () => {
    const { service, toolSessions } = setup();
    const port = new StubAgentPort();
    port.supportsHttpMcp = true;
    service.serveAt({ connection: credential => ({ url: 'http://127.0.0.1:1/mcp', headers: { 'x-credential': credential } }) });
    const [server] = toolSessions.open(port, { requester: { role: 'DEVELOPER', roleName: 'Developer', conversationId: 'c1' } });
    const credential = server!.headers['x-credential']!;

    expect(service.isOpen(credential)).toBe(true);
    expect((await service.describe(credential))?.tools.map(tool => tool.name)).toContain('artifact_update');
    await expect(service.call(credential, 'artifact_list', {})).resolves.toEqual({ status: 'done', text: 'No artifact matches.', isError: false });
  });

  it('should refuse a credential that is not open', async () => {
    const { service } = setup();

    expect(service.isOpen('unknown')).toBe(false);
    await expect(service.describe('unknown')).resolves.toBeUndefined();
    await expect(service.call('unknown', 'artifact_list', {})).resolves.toEqual({ status: 'closed' });
  });
});
