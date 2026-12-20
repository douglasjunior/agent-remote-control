import { Logger } from '@nestjs/common';
import { describe, expect, it, rs } from '@rstest/core';

import { AgentRegistryService } from '../../agent-definitions/services/agent-registry.service.js';
import { TaskFlowService } from '../../artifacts/services/task-flow.service.js';
import { ARTIFACT_AT, buildArtifact } from '../../artifacts/testing/artifact.fixture.js';
import { createArtifactsService } from '../../artifacts/testing/artifacts-service.fixture.js';
import { SHOW_PREVIEW_TOOL_TIMEOUT_MS } from '../../preview/constants/preview-limits.constant.js';
import { PreviewFocusNotifierService } from '../../preview/services/preview-focus-notifier.service.js';
import { PreviewOutputService } from '../../preview/services/preview-output.service.js';
import { PreviewRunsService } from '../../preview/services/preview-runs.service.js';
import { PreviewTargetService } from '../../preview/services/preview-target.service.js';
import { PreviewVariablesService } from '../../preview/services/preview-variables.service.js';
import { StubPreviewBundlePort, StubPreviewChoicePort, StubPreviewNetworkPort, StubPreviewProcessPort } from '../../preview/testing/stub-preview-ports.js';
import { StubPreviewProxyPort } from '../../preview/testing/stub-preview-proxy.js';
import { ShowPreviewUseCase } from '../../preview/use-cases/show-preview.use-case.js';
import { StartPreviewUseCase } from '../../preview/use-cases/start-preview.use-case.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { StubProjectPreviewPort, StubProjectRepositoryPort, StubProjectSetupPort, StubProjectTemplatesPort, StubProjectVariablesPort } from '../../projects/testing/stub-project-ports.js';
import { AddVariableKeysUseCase } from '../../projects/use-cases/add-variable-keys.use-case.js';
import { CreateProjectFromTemplateUseCase } from '../../projects/use-cases/create-project-from-template.use-case.js';
import { ListVariableKeysUseCase } from '../../projects/use-cases/list-variable-keys.use-case.js';
import { ReadProjectPreviewUseCase } from '../../projects/use-cases/read-project-preview.use-case.js';
import { RecordProjectPreviewUseCase } from '../../projects/use-cases/record-project-preview.use-case.js';
import { previewRevision } from '../../projects/utils/project-preview-write.util.js';
import { StubGitAvailability } from '../../requirements/testing/stub-git-availability.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubProjectGitPort } from '../../workspace/testing/project-git.stub.js';
import { StubFileFingerprintPort } from '../../workspace/testing/stub-file-fingerprint.port.js';
import { StubTaskFoldersPort } from '../../workspace/testing/stub-task-folders.port.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import type { AgentRequest, AgentRequester } from '../models/agent-request.model.js';
import { AgentRequestParserService } from '../services/agent-request-parser.service.js';
import { AgentToolSessionsService } from '../services/agent-tool-sessions.service.js';
import { ArtifactPromptFormatterService } from '../services/artifact-prompt-formatter.service.js';
import { ConversationRuntimeService } from '../services/conversation-runtime.service.js';
import { StubAgentPortFactory } from '../testing/stub-agent-port-factory.js';
import { StubAgentSkillsPort } from '../testing/stub-agent-skills.port.js';

import { RunAgentRequestsUseCase } from './run-agent-requests.use-case.js';
import { UndoDirectChangeUseCase } from './undo-direct-change.use-case.js';


const CONVERSATION = 'c1';
const held = { role: 'DEVELOPER', roleName: 'Developer Agent', delegationId: 'dev-1', since: ARTIFACT_AT };

function setup(initialProjects: string[] = ['shop']) {
  const artifacts = createArtifactsService({
    conversationId: CONVERSATION,
    initial: [
      buildArtifact({ id: 'F-1', type: 'feature', title: 'Checkout' }),
      buildArtifact({ id: 'T-1', title: 'API', parentId: 'F-1', assignee: held }),
      buildArtifact({ id: 'T-2', title: 'Cart', parentId: 'F-1', status: 'done' }),
      buildArtifact({ id: 'T-3', title: 'Docs' }),
    ],
  });
  const workspace = new StubWorkspacePort(initialProjects);
  const projectPreviews = new StubProjectPreviewPort();
  const projectSetup = new StubProjectSetupPort();
  const projectVariables = new StubProjectVariablesPort(projectPreviews);
  const projects = new CreateProjectFromTemplateUseCase(workspace, new StubProjectTemplatesPort(), new StubProjectRepositoryPort(), projectPreviews, projectSetup, new StubGitAvailability());
  const previewProcesses = new StubPreviewProcessPort();
  const previewNetwork = new StubPreviewNetworkPort();
  const previewOutputs = new PreviewOutputService();
  const previewRuns = new PreviewRunsService(previewProcesses, previewNetwork, new StubPreviewProxyPort(), new StubPreviewBundlePort(), new StubRuntimeSettings(), new StubFileFingerprintPort(), previewOutputs, new PreviewVariablesService(projectVariables));
  const taskFolders = new StubTaskFoldersPort();
  const previewTargets = new PreviewTargetService(workspace, projectPreviews, artifacts.service, taskFolders);
  const previewFocus = new PreviewFocusNotifierService();
  const showPreview = new ShowPreviewUseCase(previewTargets, previewRuns, new StartPreviewUseCase(previewTargets, previewRuns), previewFocus, new StubPreviewChoicePort(), previewOutputs);
  const projectGit = new StubProjectGitPort();
  const runtime = new ConversationRuntimeService(new StubAgentPortFactory(), new AgentToolSessionsService(), new StubRuntimeSettings());
  const undoDirectChange = new UndoDirectChangeUseCase(artifacts.service, projectGit, runtime);
  const useCase = new RunAgentRequestsUseCase(artifacts.service, new AgentRegistryService(), new ArtifactPromptFormatterService(), new StubAgentSkillsPort(), new AgentRequestParserService(), projects, new ReadProjectPreviewUseCase(workspace, projectPreviews), new RecordProjectPreviewUseCase(workspace, projectPreviews), showPreview, undoDirectChange, new TaskFlowService(taskFolders), new ListVariableKeysUseCase(workspace, projectVariables), new AddVariableKeysUseCase(workspace, projectVariables));
  return { useCase, artifacts, workspace, projectPreviews, projectVariables, projectSetup, previewProcesses, previewNetwork, previewRuns, taskFolders, previewFocus, showPreview, projectGit, undoDirectChange };
}

function setupSkills() {
  const skills = new StubAgentSkillsPort();
  const artifacts = createArtifactsService({ conversationId: CONVERSATION });
  const workspace = new StubWorkspacePort([]);
  const projectPreviews = new StubProjectPreviewPort();
  const projects = new CreateProjectFromTemplateUseCase(workspace, new StubProjectTemplatesPort(), new StubProjectRepositoryPort(), projectPreviews, new StubProjectSetupPort(), new StubGitAvailability());
  const previewRuns = new PreviewRunsService(new StubPreviewProcessPort(), new StubPreviewNetworkPort(), new StubPreviewProxyPort(), new StubPreviewBundlePort(), new StubRuntimeSettings(), new StubFileFingerprintPort(), new PreviewOutputService(), new PreviewVariablesService(new StubProjectVariablesPort(projectPreviews)));
  const previewTargets = new PreviewTargetService(workspace, projectPreviews, artifacts.service, new StubTaskFoldersPort());
  const showPreview = new ShowPreviewUseCase(previewTargets, previewRuns, new StartPreviewUseCase(previewTargets, previewRuns), new PreviewFocusNotifierService(), new StubPreviewChoicePort(), new PreviewOutputService());
  const runtime = new ConversationRuntimeService(new StubAgentPortFactory(), new AgentToolSessionsService(), new StubRuntimeSettings());
  const projectGit = new StubProjectGitPort();
  const useCase = new RunAgentRequestsUseCase(artifacts.service, new AgentRegistryService(), new ArtifactPromptFormatterService(), skills, new AgentRequestParserService(), projects, new ReadProjectPreviewUseCase(workspace, projectPreviews), new RecordProjectPreviewUseCase(workspace, projectPreviews), showPreview, new UndoDirectChangeUseCase(artifacts.service, projectGit, runtime), new TaskFlowService(new StubTaskFoldersPort()), new ListVariableKeysUseCase(workspace, new StubProjectVariablesPort(projectPreviews)), new AddVariableKeysUseCase(workspace, new StubProjectVariablesPort(projectPreviews)));
  return { useCase, skills };
}

const WEB_PREVIEW = { setup: [], services: [previewService({ name: 'web', command: 'pnpm dev -- --port {port}', web: true })] };

const as = (role: string, extra: Partial<AgentRequester> = {}): AgentRequester => ({ role, roleName: role, conversationId: CONVERSATION, ...extra });
const update = (id: string, changes: Partial<Extract<AgentRequest, { kind: 'update' }>> = {}): AgentRequest => ({ kind: 'update', id, sections: [], pullRequests: [], ...changes });

describe('RunAgentRequestsUseCase', () => {
  describe('resolve', () => {
    const resolve = (useCase: RunAgentRequestsUseCase, response: string, runAgent: (results: string) => Promise<string>) =>
      useCase.resolve(response, runAgent, as('CEO'), () => false, () => undefined);

    it('should carry out the updates and comments that go with an answer and keep the answer, without prompting the agent again', async () => {
      const { useCase, artifacts } = setup();
      const runAgent = rs.fn(async () => 'Never.');

      const resolved = await resolve(useCase, 'Noted on the board.\n<artifact_comment id="T-3">Seen.</artifact_comment>\n<artifact_update id="T-3" status="in_progress"/>', runAgent);

      expect(runAgent).not.toHaveBeenCalled();
      expect(resolved.response).toBe('Noted on the board.');
      expect(resolved.requestResults).toContain('<request_result request="update" id="T-3" status="ok">');
      expect(await artifacts.service.get(CONVERSATION, 'T-3')).toMatchObject({ status: 'in_progress' });
    });

    it.each([
      [
        'a read',
        'Let me look.\n<artifact_list/>',
        'Your last response read from the board or the skills, so it was not taken as your final answer. Go on with your work with these results, then write your whole final answer again, opened the way your instructions say.',
      ],
      [
        'a read next to a creation',
        'Let me look.\n<artifact_create type="task" title="Login" project="shop"/>\n<artifact_list/>',
        'Your last response read from the board or the skills, so it was not taken as your final answer. Go on with your work with these results, then write your whole final answer again, opened the way your instructions say.',
      ],
      [
        'a creation next to the text of an answer',
        'I will hand it to the developer.\n<artifact_create type="task" title="Login" project="shop"/>\n<artifact_comment id="T-3">Seen.</artifact_comment>',
        'Your last response created artifacts, whose ids are in these results, so it was not taken as your final answer. Go on with your work with those ids, then write your whole final answer again, opened the way your instructions say.',
      ],
      [
        'a failed write',
        'Done.\n<artifact_update id="T-9" status="done"/>',
        'Some of the requests of your last response failed, so it was not taken as your final answer. Go on with your work, then write your whole final answer again, opened the way your instructions say.',
      ],
      [
        'an invalid request next to a read',
        'Done.\n<artifact_read/>\n<artifact_list/>',
        'Some of the requests of your last response failed, so it was not taken as your final answer. Go on with your work, then write your whole final answer again, opened the way your instructions say.',
      ],
      [
        'only writes',
        '<artifact_comment id="T-3">Seen.</artifact_comment>',
        'Your last response had only requests, so it was not taken as your final answer. Go on with your work, then write your whole final answer, opened the way your instructions say.',
      ],
    ])('should prompt the agent again with the results after a response with %s', async (_name, response, note) => {
      const { useCase } = setup();
      const runAgent = rs.fn(async (_results: string) => 'Final answer.');

      const resolved = await resolve(useCase, response, runAgent);

      expect(resolved).toEqual({ response: 'Final answer.' });
      expect(runAgent).toHaveBeenCalledTimes(1);
      expect(runAgent.mock.calls[0]![0]).toMatch(/^<request_results>\n[\s\S]*<\/request_results>\n/);
      expect(runAgent.mock.calls[0]![0].endsWith(`\n${note}`)).toBe(true);
    });
  });

  it('should log why each failed request failed', async () => {
    const { useCase } = setup();
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    await useCase.execute([
      { kind: 'invalid', tag: '<artifact_read>', reason: 'Name the artifact.' },
      { kind: 'list' },
      update('T-9', { status: 'done' }),
    ], as('CEO'));
    const messages = warn.mock.calls.map(([message]) => message);
    warn.mockRestore();

    expect(messages).toEqual([
      '[Agent Request Failed] Role=CEO, Request=invalid, Reason="Name the artifact. (in <artifact_read>)"',
      '[Agent Request Failed] Role=CEO, Request=update, Id=T-9, Reason="Unknown artifact "T-9"."',
    ]);
  });

  it('should answer every request in order, inside one results block, sending the agent to its skills when one failed', async () => {
    const { useCase } = setup();

    const results = (await useCase.execute([
      { kind: 'invalid', tag: '<artifact_read>', reason: 'Name the artifact.' },
      { kind: 'list' },
    ], as('CEO'))).text;

    expect(results).toBe([
      '<request_results>',
      '<request_result request="invalid" status="error">\nName the artifact. (in <artifact_read>)\n</request_result>',
      '<request_result request="list" status="ok">',
      '- F-1 [feature] "Checkout" · status: ready · projects: shop · refinement: business done, design done, technical done',
      '- T-1 [task] "API" · status: ready · project: shop · parent: F-1 · refinement: business done, design done, technical done · with: DEVELOPER',
      '- T-3 [task] "Docs" · status: ready · flow: direct change · project: shop · refinement: business done, design done, technical done',
      '</request_result>',
      '</request_results>',
      'Some requests failed, for the reasons above. Before writing them again, check their grammar in your skills (the [SKILLS] list of your instructions).',
    ].join('\n'));
    expect((await useCase.execute([{ kind: 'list' }], as('CEO'))).text).not.toContain('Some requests failed');
  });

  describe('list and read', () => {
    it('should list only tasks for an agent that works on tasks, with the filters of the request', async () => {
      const { useCase } = setup();

      const results = (await useCase.execute([{ kind: 'list', types: ['feature'], statuses: 'all', parent: 'F-1', project: 'shop' }], as('DEVELOPER'))).text;

      expect(results).toContain('- T-1 [task]');
      expect(results).toContain('- T-2 [task]');
      expect(results).not.toContain('F-1 [feature]');
    });

    it('should list the roots with parent none and resolve a ref of the same response', async () => {
      const { useCase } = setup();

      const results = (await useCase.execute([
        { kind: 'create', ref: 'web', type: 'feature', title: 'Web', project: 'web', sections: [] },
        { kind: 'list', parent: null },
        { kind: 'list', parent: 'web' },
      ], as('PRODUCT_OWNER'))).text;

      expect(results).toContain('<request_result request="create" id="F-2" ref="web" status="ok">\nCreated feature F-2 "Web" in project web, status backlog.');
      expect(results).toContain('- F-2 [feature] "Web"');
      expect(results).toContain('No artifact matches.');
    });

    it('should read several artifacts, a feature in full only for an agent that manages the board', async () => {
      const { useCase } = setup();

      const owner = (await useCase.execute([{ kind: 'read', ids: ['F-1'], tree: true }], as('PRODUCT_OWNER'))).text;
      const ceo = (await useCase.execute([{ kind: 'read', ids: ['F-1', 'T-3'], tree: false }], as('CEO'))).text;
      const ceoTree = (await useCase.execute([{ kind: 'read', ids: ['F-1'], tree: true }], as('CEO'))).text;

      expect(owner).toContain('# F-1 · Checkout');
      expect(owner).toContain('---\n\n# T-1 · API');
      expect(ceo).toContain('<request_result request="read" id="F-1,T-3" status="ok">');
      expect(ceo).toContain('- Children:');
      expect(ceoTree).toContain('Reading a whole feature with its tasks is reserved to the agents that manage the board.');
    });

    it.each([
      [{ kind: 'read', ids: ['T-9'], tree: false }, 'DEVELOPER', 'Unknown artifact "T-9".'],
      [{ kind: 'read', ids: ['T-3', 'F-1'], tree: false }, 'DEVELOPER', 'F-1 is a feature; you work on tasks only.'],
    ] as const)('should refuse to read %j as %s', async (request, role, reason) => {
      const { useCase } = setup();

      expect((await useCase.execute([request], as(role))).text).toContain(`status="error">\n${reason}`);
    });
  });

  describe('create', () => {
    it('should create with the sections and refinements of the agent, resolving refs of earlier requests', async () => {
      const { useCase, artifacts } = setup();

      await useCase.execute([
        { kind: 'create', ref: 'feat', type: 'feature', title: 'Search', project: 'shop', sections: [{ section: 'overview', content: 'Find products.', mode: 'replace' }], refinement: { business: 'done' } },
        { kind: 'create', ref: 'index', type: 'task', title: 'Index', parent: 'feat', sections: [] },
        { kind: 'create', type: 'task', title: 'Ranking', parent: 'feat', dependsOn: ['index'], sections: [] },
        { kind: 'create', type: 'task', title: 'Loose', parent: null, project: 'web', dependsOn: ['T-3'], sections: [] },
      ], as('PRODUCT_OWNER'));

      expect(await artifacts.service.get(CONVERSATION, 'F-2')).toMatchObject({ sections: { overview: 'Find products.' }, refinement: { business: 'done', design: 'skipped', technical: 'pending' } });
      expect(await artifacts.service.get(CONVERSATION, 'T-4')).toMatchObject({ parentId: 'F-2', projectName: 'shop', history: [{ actor: { kind: 'agent', role: 'PRODUCT_OWNER' } }] });
      expect(await artifacts.service.get(CONVERSATION, 'T-5')).toMatchObject({ parentId: 'F-2', dependsOn: ['T-4'] });
      expect(await artifacts.service.get(CONVERSATION, 'T-6')).toMatchObject({ parentId: null, projectName: 'web', dependsOn: ['T-3'] });
    });

    it('should create a feature with several projects and tell them in the result', async () => {
      const { useCase, artifacts } = setup();

      const results = (await useCase.execute([{ kind: 'create', type: 'feature', title: 'Search', projects: ['shop', 'web'], sections: [] }], as('PRODUCT_OWNER'))).text;

      expect(results).toContain('Created feature F-2 "Search" in projects shop, web, status backlog.');
      expect(await artifacts.service.get(CONVERSATION, 'F-2')).toMatchObject({ projectName: null, projectNames: ['shop', 'web'] });
    });

    it.each([
      [{ kind: 'create', type: 'task', title: 'X', project: 'shop', sections: [] }, 'DEVELOPER', 'You cannot create artifacts.'],
      [{ kind: 'create', type: 'task', title: 'X', project: 'shop', sections: [{ section: 'technical_solution', content: 'x', mode: 'replace' }] }, 'PRODUCT_OWNER', 'You cannot write the sections technical_solution.'],
      [{ kind: 'create', type: 'task', title: 'X', project: 'nowhere', sections: [] }, 'TECH_LEAD', 'Unknown project "nowhere". Use one of the project folders exactly as written: shop, web, my-app.'],
    ] as const)('should refuse to create %j as %s', async (request, role, reason) => {
      const { useCase } = setup();

      expect((await useCase.execute([request], as(role))).text).toContain(`status="error">\n${reason}`);
    });

    it('should let an agent that creates artifacts write their overview, a section its role does not update', async () => {
      const { useCase, artifacts } = setup();

      const created = (await useCase.execute([{ kind: 'create', type: 'task', title: 'Cache', project: 'shop', sections: [{ section: 'overview', content: 'Cache the catalog.', mode: 'replace' }] }], as('TECH_LEAD'))).text;
      const updated = (await useCase.execute([update('T-4', { sections: [{ section: 'overview', content: 'x', mode: 'replace' }] })], as('TECH_LEAD'))).text;

      expect(created).toContain('<request_result request="create" id="T-4" status="ok">');
      expect(await artifacts.service.get(CONVERSATION, 'T-4')).toMatchObject({ sections: { overview: 'Cache the catalog.' } });
      expect(updated).toContain('status="error">\nYou cannot write the sections overview.');
    });

    it('should refuse refinement states from an agent that cannot set them, keeping the ref in the result', async () => {
      const { artifacts, workspace, projectPreviews, showPreview, undoDirectChange } = setup();
      const registry = new AgentRegistryService();
      registry.registerDefinition({ ...registry.getDefinition('PRODUCT_OWNER')!, artifacts: { scope: 'tree', create: true, sections: [], fields: [] } });
      const projects = new CreateProjectFromTemplateUseCase(workspace, new StubProjectTemplatesPort(), new StubProjectRepositoryPort(), projectPreviews, new StubProjectSetupPort(), new StubGitAvailability());
      const restricted = new RunAgentRequestsUseCase(artifacts.service, registry, new ArtifactPromptFormatterService(), new StubAgentSkillsPort(), new AgentRequestParserService(), projects, new ReadProjectPreviewUseCase(workspace, projectPreviews), new RecordProjectPreviewUseCase(workspace, projectPreviews), showPreview, undoDirectChange, new TaskFlowService(new StubTaskFoldersPort()), new ListVariableKeysUseCase(workspace, new StubProjectVariablesPort(projectPreviews)), new AddVariableKeysUseCase(workspace, new StubProjectVariablesPort(projectPreviews)));

      const results = (await restricted.execute([{ kind: 'create', ref: 'r', type: 'task', title: 'X', project: 'shop', refinement: { business: 'done' }, sections: [] }], as('PRODUCT_OWNER'))).text;

      expect(results).toContain('<request_result request="create" ref="r" status="error">\nYou cannot set the refinement states.');
    });
  });

  describe('update and comment', () => {
    it('should let the agent holding a task write what its role writes', async () => {
      const { useCase, artifacts } = setup();

      const results = (await useCase.execute([
        update('T-1', {
          branch: 'feat/t-1',
          note: 'Implemented',
          sections: [{ section: 'implementation_notes', content: 'Done.', mode: 'append' }],
        }),
      ], as('DEVELOPER', { delegationId: 'dev-1', artifactId: 'T-1' }))).text;

      expect(results).toContain('<request_result request="update" id="T-1" status="ok">\nUpdated T-1; its status is ready.');
      expect(await artifacts.service.get(CONVERSATION, 'T-1')).toMatchObject({ branch: 'feat/t-1', sections: { implementation_notes: 'Done.' } });
    });

    it('should let an agent that writes projects replace the projects of a feature, and refuse a project its tasks work in to be dropped', async () => {
      const { useCase, artifacts } = setup();

      const results = (await useCase.execute([update('F-1', { projects: ['shop', 'web'] }), update('F-1', { projects: ['web'] })], as('PRODUCT_OWNER'))).text;

      expect(results).toContain('<request_result request="update" id="F-1" status="ok">\nUpdated F-1;');
      expect(results).toContain('F-1 still has tasks in "shop" (T-1, T-2), so it keeps that project');
      expect(await artifacts.service.get(CONVERSATION, 'F-1')).toMatchObject({ projectNames: ['shop', 'web'] });
    });

    it('should refuse the projects of a feature to an agent that does not write projects', async () => {
      const { useCase } = setup();

      expect((await useCase.execute([update('F-1', { projects: ['web'] })], as('UX_DESIGNER'))).text).toContain('status="error">\nYou cannot change project.');
    });

    it('should link a pull request with the repository of the project it changes', async () => {
      const { useCase, artifacts } = setup();

      await useCase.execute([update('T-1', { pullRequests: [{ url: 'https://x/pull/1', repository: 'repositories/api' }] })], as('DEVELOPER', { delegationId: 'dev-1', artifactId: 'T-1' }));

      expect(await artifacts.service.get(CONVERSATION, 'T-1')).toMatchObject({ pullRequests: [{ url: 'https://x/pull/1', repository: 'repositories/api' }] });
    });

    it('should let the CEO move the status and refinements of an artifact another agent holds', async () => {
      const { useCase, artifacts } = setup();

      await useCase.execute([update('T-1', { status: 'in_progress', refinement: { technical: 'done' } })], as('CEO'));

      expect(await artifacts.service.get(CONVERSATION, 'T-1')).toMatchObject({ status: 'in_progress' });
    });

    it('should resolve refs of the same response in the dependencies of an update', async () => {
      const { useCase, artifacts } = setup();

      await useCase.execute([
        { kind: 'create', ref: 'api', type: 'task', title: 'API', parent: 'F-1', sections: [] },
        update('T-3', { parent: 'F-1' }),
        update('T-3', { dependsOn: ['api'] }),
      ], as('TECH_LEAD'));

      expect(await artifacts.service.get(CONVERSATION, 'T-3')).toMatchObject({ parentId: 'F-1', dependsOn: ['T-4'] });
    });

    it('should resolve a ref of the same response in the id, parent and dependencies', async () => {
      const { useCase, artifacts } = setup();

      await useCase.execute([
        { kind: 'create', ref: 'new', type: 'feature', title: 'New', project: 'shop', sections: [] },
        update('T-3', { parent: 'new', dependsOn: [], title: 'Guides', project: 'shop' }),
        update('new', { title: 'Newer', parent: null }),
      ], as('TECH_LEAD'));

      expect(await artifacts.service.get(CONVERSATION, 'T-3')).toMatchObject({ parentId: 'F-2', title: 'Guides' });
      expect(await artifacts.service.get(CONVERSATION, 'F-2')).toMatchObject({ title: 'Newer' });
    });

    it.each([
      ['an unknown artifact', update('T-9', { status: 'done' }), as('CEO'), 'Unknown artifact "T-9".'],
      ['a task other than the delegated one', update('T-3', { branch: 'x' }), as('DEVELOPER', { artifactId: 'T-1' }), 'You may change only T-1, the artifact you were delegated.'],
      ['a task when none was delegated', update('T-3', { branch: 'x' }), as('GIT_OPS'), 'You may change only the artifact you were delegated, and this task delegated none.'],
      ['an artifact held by another agent', update('T-1', { title: 'x' }), as('TECH_LEAD'), 'T-1 is with Developer Agent (DEVELOPER) right now, and an artifact is changed only by the agent holding it. Comment on it instead, or wait until it is released.'],
      ['content of a held artifact by the CEO', update('T-1', { status: 'done', sections: [{ section: 'overview', content: 'x', mode: 'append' }] }), as('CEO'), 'T-1 is with Developer Agent (DEVELOPER) right now'],
      ['a field outside the role', update('T-1', { status: 'done' }), as('DEVELOPER', { delegationId: 'dev-1', artifactId: 'T-1' }), 'You cannot change status.'],
      ['a section outside the role', update('T-3', { sections: [{ section: 'overview', content: 'x', mode: 'replace' }] }), as('TECH_LEAD'), 'You cannot write the sections overview.'],
      ['pull requests outside the role', update('T-3', { pullRequests: [{ url: 'https://x/pull/1' }] }), as('TECH_LEAD'), 'You cannot change pull_requests.'],
      ['an invalid change', update('T-3', { status: 'ready', parent: 'T-2' }), as('CEO'), 'A task goes under a feature, and T-2 is a task.'],
    ])('should refuse %s', async (_name, request, requester, reason) => {
      const { useCase } = setup();

      expect((await useCase.execute([request], requester)).text).toContain(`status="error">\n${reason}`);
    });

    it('should leave freezing to the server and unfreezing to the user', async () => {
      const { useCase, artifacts } = setup();
      artifacts.store.artifactsOf(CONVERSATION).set('T-9', buildArtifact({ id: 'T-9', status: 'frozen' }));

      const results = (await useCase.execute([update('T-3', { status: 'frozen' }), update('T-9', { status: 'ready' }), update('T-9', { title: 'Renamed' })], as('CEO'))).text;

      expect(results).toContain('<request_result request="update" id="T-3" status="error">\nOnly the server freezes an artifact. Set blocked to hold it yourself.');
      expect(results).toContain('<request_result request="update" id="T-9" status="error">\nT-9 is frozen after too many delegations, and only the user takes it out.');
      expect(results).toContain('<request_result request="update" id="T-9" status="ok">');
      expect(await artifacts.service.get(CONVERSATION, 'T-9')).toMatchObject({ status: 'frozen', title: 'Renamed' });
    });

    it('should comment on any artifact the agent reads', async () => {
      const { useCase, artifacts } = setup();

      const results = (await useCase.execute([
        { kind: 'comment', id: 'T-1', text: 'APPROVED' },
        { kind: 'comment', id: 'F-1', text: 'No' },
        { kind: 'comment', id: 'T-9', text: 'No' },
      ], as('CODE_REVIEWER'))).text;

      expect(results).toContain('<request_result request="comment" id="T-1" status="ok">\nCommented on T-1; its status is ready.');
      expect(results).toContain('<request_result request="comment" id="F-1" status="error">\nF-1 is a feature; you work on tasks only.');
      expect(results).toContain('<request_result request="comment" id="T-9" status="error">\nUnknown artifact "T-9".');
      expect((await artifacts.service.get(CONVERSATION, 'T-1'))?.history.at(-1)).toMatchObject({ kind: 'commented', text: 'APPROVED' });
    });
  });

  describe('skills', () => {
    it('should return the full content of the skills of the role', async () => {
      const { useCase, skills } = setupSkills();
      skills.skills = {
        QA: [
          { name: 'playwright-web', description: 'Web.', content: 'Open the browser.' },
          { name: 'api-testing', description: 'API.', content: 'Call the endpoints.' },
        ],
      };

      const onSkill = rs.fn();
      const results = (await useCase.execute([{ kind: 'skill_read', names: ['playwright-web', 'api-testing'] }], as('QA'), onSkill)).text;
      await useCase.execute([{ kind: 'list' }], as('QA'), onSkill);

      expect(onSkill).toHaveBeenCalledTimes(1);
      expect(onSkill).toHaveBeenCalledWith({ kind: 'skill', id: expect.any(String), action: 'read', names: ['playwright-web', 'api-testing'], status: 'completed' });

      expect(results).toBe([
        '<request_results>',
        '<request_result request="skill_read" name="playwright-web,api-testing" status="ok">',
        '# Skill: playwright-web\n\nOpen the browser.\n\n---\n\n# Skill: api-testing\n\nCall the endpoints.',
        '</request_result>',
        '</request_results>',
      ].join('\n'));
    });

    it('should name the skills of the role when one is unknown', async () => {
      const { useCase, skills } = setupSkills();
      skills.skills = { QA: [{ name: 'playwright-web', description: 'Web.', content: 'Open the browser.' }] };

      const onSkill = rs.fn();
      const unknown = (await useCase.execute([{ kind: 'skill_read', names: ['playwright-web', 'cypress'] }], as('QA'), onSkill)).text;
      expect(onSkill).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', error: 'Unknown skill "cypress". Your skills are: playwright-web.' }));
      const none = (await useCase.execute([{ kind: 'skill_read', names: ['cypress'] }], as('CEO'))).text;

      expect(unknown).toContain('<request_result request="skill_read" name="playwright-web,cypress" status="error">\nUnknown skill "cypress". Your skills are: playwright-web.');
      expect(none).toContain('Unknown skill "cypress". Your role has no skills.');
    });

    it('should list every skill with its roles for a role that writes skills, and refuse any other', async () => {
      const { useCase, skills } = setupSkills();
      skills.writers = ['CEO'];
      skills.listing = [
        { name: 'api-testing', description: 'API.', roles: ['QA'], builtIn: true },
        { name: 'electron-testing', description: 'Electron.', roles: ['QA', 'DEVELOPER'], builtIn: false },
      ];

      const listed = (await useCase.execute([{ kind: 'skill_list' }], as('CEO'))).text;
      skills.listing = [];
      const empty = (await useCase.execute([{ kind: 'skill_list' }], as('CEO'))).text;
      skills.writers = [];
      const refused = (await useCase.execute([{ kind: 'skill_list' }], as('QA'))).text;

      expect(listed).toContain('<request_result request="skill_list" status="ok">\n- api-testing (built-in; roles: QA): API.\n- electron-testing (user; roles: QA, DEVELOPER): Electron.\n</request_result>');
      expect(empty).toContain('There are no skills.');
      expect(refused).toContain('<request_result request="skill_list" status="error">\nListing the skills of every role is reserved to the agents that write skills.');
    });

    it('should write a skill and report whether it was created, updated or refused', async () => {
      const { useCase, skills } = setupSkills();
      const write = { kind: 'skill_write' as const, name: 'electron-testing', description: 'Electron.', roles: ['QA'], content: '# Electron' };

      const onSkill = rs.fn();
      const created = (await useCase.execute([write], as('CEO'), onSkill)).text;
      skills.writeResult = { ok: true, created: false };
      const updated = (await useCase.execute([write], as('CEO'), onSkill)).text;
      skills.writeResult = { ok: false, error: 'You cannot write skills.' };
      const refused = (await useCase.execute([write], as('QA'), onSkill)).text;

      expect(onSkill.mock.calls.map(([activity]) => [activity.status, activity.created, activity.error])).toEqual([
        ['completed', true, undefined],
        ['completed', false, undefined],
        ['failed', undefined, 'You cannot write skills.'],
      ]);

      expect(skills.written[0]).toEqual({ name: 'electron-testing', description: 'Electron.', roles: ['QA'], content: '# Electron' });
      expect(created).toContain('<request_result request="skill_write" name="electron-testing" status="ok">\nCreated skill "electron-testing" for QA. Agents of those roles see it in their skill catalog from their next delegation');
      expect(updated).toContain('Updated skill "electron-testing" for QA.');
      expect(refused).toContain('<request_result request="skill_write" name="electron-testing" status="error">\nYou cannot write skills.');
    });
  });

  describe('projects', () => {
    it('should create a project from a template without running setup, and refuse unauthorized roles or invalid names', async () => {
      const { useCase, projectSetup } = setup(['existing']);

      const created = (await useCase.execute([{ kind: 'project_create', name: 'My Shop', template: 'web-app' }], as('CEO'))).text;
      const duplicate = (await useCase.execute([{ kind: 'project_create', name: 'existing', template: 'web-app' }], as('GIT_OPS'))).text;
      const refused = (await useCase.execute([{ kind: 'project_create', name: 'Blog', template: 'web-app' }], as('DEVELOPER'))).text;

      expect(created).toContain('<request_result request="project_create" name="my-shop" status="ok">\nCreated project "my-shop" from template "web-app". Working Vite, React 19');
      expect(created).toContain('Read the project\'s AGENTS.md before planning work in it.');
      expect(projectSetup.runs).toHaveLength(0);
      expect(duplicate).toContain('<request_result request="project_create" name="existing" status="error">\nA project named "existing" already exists');
      expect(refused).toContain('<request_result request="project_create" name="Blog" status="error">\nYou cannot create projects from a template.');
    });

    it('should record the preview of a project at the revision the agent read, and refuse one that does not hold together', async () => {
      const { useCase, projectPreviews } = setup(['shop', 'notes']);
      const preview = {
        setup: [{ name: 'install', command: 'pnpm install', directory: null }],
        services: [
          previewService({ name: 'db', command: 'docker compose run --rm --no-deps -p 127.0.0.1:{port}:5432 db' }),
          previewService({ name: 'api', command: 'pnpm dev --port {port}', directory: 'apps/api', dependsOn: ['db'] }),
          previewService({ name: 'store', command: 'vite --port {port}', directory: 'apps/store', web: true, dependsOn: ['api'] }),
          previewService({ name: 'admin', command: 'vite --port {port}', directory: 'apps/admin', web: true, dependsOn: ['api'] }),
        ],
      };

      const ok = (await useCase.execute([{ kind: 'project_set_preview', project: 'shop', revision: null, preview }], as('TECH_LEAD', { roleName: 'Tech Lead Agent' }))).text;

      expect(ok).toContain('<request_result request="project_set_preview" name="shop" status="ok">\nRecorded the preview of project "shop". The user can open "store", "admin". Its running previews stopped and start again with it when opened. Its revision is "');
      const revision = /Its revision is "([0-9a-f]{16})"/.exec(ok)![1];
      expect(await projectPreviews.get('shop')).toEqual(preview);

      const pageless = (await useCase.execute([{ kind: 'project_set_preview', project: 'shop', revision, preview: { setup: [], services: [preview.services[0]] } }], as('TECH_LEAD'))).text;
      expect(pageless).toContain('No service shows a page, so the user has no preview to open.');

      expect((await useCase.execute([{ kind: 'project_set_preview', project: 'shop', revision: null, preview }], as('CODE_REVIEWER'))).text).toContain('You cannot record project previews.');
      expect((await useCase.execute([{ kind: 'project_set_preview', project: 'missing', revision: null, preview }], as('TECH_LEAD'))).text).toContain('Unknown project "missing"');
      const invalid = (await useCase.execute([
        {
          kind: 'project_set_preview',
          project: 'notes',
          revision: null,
          preview: { setup: [], services: [previewService({ name: 'Web', command: 'vite', web: true, dependsOn: ['api'] })] },
        },
      ], as('TECH_LEAD'))).text;
      expect(invalid).toContain('Invalid preview:\n- services.0.name: A name is lower case letters');
      expect(invalid).toContain('- services.0.command: Service "Web" shows a page, so its command must listen on {port}');
      expect(invalid).toContain('- services.0.dependsOn: Service "Web" depends on "api", which is not a service');
    });

    it('should record nothing over a preview recorded or edited since the agent read it, answering what it holds now', async () => {
      const { useCase, projectPreviews } = setup(['shop']);
      await projectPreviews.save('shop', WEB_PREVIEW);
      const edited = { setup: [], services: [previewService({ name: 'web', command: 'pnpm lint && vite --port {port}', web: true })] };

      const blind = (await useCase.execute([{ kind: 'project_set_preview', project: 'shop', revision: null, preview: edited }], as('TECH_LEAD'))).text;
      const stale = (await useCase.execute([{ kind: 'project_set_preview', project: 'shop', revision: 'old', preview: edited }], as('TECH_LEAD', { agentInterface: 'tools' }))).text;

      expect(blind).toContain('status="error"');
      expect(blind).toContain('The preview of project "shop" is not the one you read: it was recorded or edited since, and nothing was recorded.');
      expect(blind).toContain('as the attributes of the <project_set_preview>, <setup> and <service> tags that record it unchanged');
      expect(blind).toContain(`"revision": "${previewRevision(WEB_PREVIEW)}"`);
      expect(stale).toContain('as the input of project_set_preview that records it unchanged');
      expect(await projectPreviews.get('shop')).toEqual(WEB_PREVIEW);
    });

    it('should carry out project_set_preview with an answer without prompting again', async () => {
      const { useCase, projectPreviews } = setup(['shop']);
      const runAgent = rs.fn(async () => 'Never.');

      const resolved = await useCase.resolve(
        'Recorded.\n<project_set_preview project="shop"><service name="web" command="vite --port {port}" web="true"/></project_set_preview>',
        runAgent,
        as('TECH_LEAD', { roleName: 'Tech Lead Agent' }),
        () => false,
        () => undefined,
      );

      expect(runAgent).not.toHaveBeenCalled();
      expect(resolved.response).toBe('Recorded.');
      expect(await projectPreviews.get('shop')).toEqual({ setup: [], services: [previewService({ name: 'web', command: 'vite --port {port}', web: true })] });
    });

    it('should read the recorded preview of a project as the request that records it unchanged, for the roles that record it', async () => {
      const { useCase, projectPreviews } = setup(['shop', 'notes']);
      await projectPreviews.save('shop', {
        setup: [{ name: 'install', command: 'pnpm install', directory: null }],
        services: [
          previewService({ name: 'api', command: 'api --port {port}', directory: 'apps/api', cleanupCommand: 'docker rm -f shop-api', prepareCommand: 'pnpm migrate' }),
          previewService({ name: 'web', command: 'vite --port {port}', web: true, dependsOn: ['api'], buildCommand: 'pnpm build', outputDir: 'out' }),
        ],
      });
      const read = async (project: string, role = 'TECH_LEAD') => (await useCase.execute([{ kind: 'project_get_preview', project }], as(role))).text;

      const recorded = await read('shop');
      const json = JSON.parse(recorded.slice(recorded.indexOf('```json\n') + 8, recorded.lastIndexOf('\n```')));

      expect(json).toEqual({
        project: 'shop',
        revision: previewRevision((await projectPreviews.get('shop'))!),
        setup: [{ name: 'install', command: 'pnpm install' }],
        services: [
          { name: 'api', command: 'api --port {port}', directory: 'apps/api', cleanup_command: 'docker rm -f shop-api', prepare_command: 'pnpm migrate' },
          { name: 'web', command: 'vite --port {port}', web: true, depends_on: ['api'], build_command: 'pnpm build', output_dir: 'out' },
        ],
      });
      expect(await read('notes')).toContain('Project "notes" has no preview recorded: record one without a revision.');
      expect(await read('missing')).toContain('Unknown project "missing"');
      expect(await read('shop', 'DEVELOPER')).toContain('You cannot read project previews.');
    });

    describe('variables', () => {
      const PREVIEW = { setup: [], services: [previewService({ name: 'api', command: 'api --port {port}' }), previewService({ name: 'admin', command: 'vite', web: true }), previewService({ name: 'mysql', command: 'mysqld' })] };
      const prepare = async () => {
        const context = setup(['shop', 'notes']);
        await context.projectPreviews.save('shop', PREVIEW);
        await context.projectVariables.update('shop', () => ({ change: { services: ['api'], rows: [{ service: 'api', key: 'A', value: 's3cret-value' }, { service: 'api', key: 'B', value: '' }] }, result: null }));
        const text = async (request: AgentRequest, requester = as('TECH_LEAD')) => (await context.useCase.execute([request], requester)).text;
        return { ...context, text };
      };
      const add = (service: string, keys: string[], project = 'shop'): AgentRequest => ({ kind: 'project_add_variables', project, service, keys });

      it('should list the keys of each service and whether each has a value, never a value', async () => {
        const { text } = await prepare();

        const listed = await text({ kind: 'project_get_variables', project: 'shop' });

        expect(listed).toContain('<request_result request="project_get_variables" name="shop" status="ok">');
        expect(listed).toContain('- api: A (has a value), B (no value)\n- admin: no keys\n- mysql: no keys');
        expect(listed).not.toContain('s3cret-value');
      });

      it('should add the keys a service lacks, keeping the spelling of a stored key and the first spelling of a request', async () => {
        const { text, projectVariables } = await prepare();

        const same = await text(add('api', ['a', 'A']));
        const first = await text(add('api', ['Token', 'TOKEN', 'token']));

        expect(same).toContain('- api: A (has a value), B (no value)\n');
        expect(first).toContain('- api: A (has a value), B (no value), Token (no value)\n');
        expect(first).not.toContain('s3cret-value');
        expect(projectVariables.rows('shop').map(row => `${row.key}=${row.value}`)).toEqual(['A=s3cret-value', 'B=', 'Token=']);
      });

      it.each([
        [['PORT'], 'The key "PORT" is reserved by ARC (code: projectVariables.reservedKey)'],
        [['ARC_X'], 'reserved by ARC (code: projectVariables.reservedKey)'],
        [['pwd'], 'reserved by ARC (code: projectVariables.reservedKey)'],
        [['bad-key'], 'The key "bad-key" is not valid: a key starts with a letter or an underscore, holds only letters, digits and underscores, and has at most 128 characters (code: projectVariables.invalidKey)'],
        [['OK_KEY', 'PORT'], 'The key "PORT" is reserved by ARC (code: projectVariables.reservedKey)'],
      ])('should refuse the keys %j with the reason and its code and add nothing', async (keys, reason) => {
        const { text, projectVariables } = await prepare();

        const refused = await text(add('api', keys));

        expect(refused).toContain('status="error"');
        expect(refused).toContain(reason);
        expect(projectVariables.rows('shop').map(row => row.key)).toEqual(['A', 'B']);
      });

      it('should refuse an addition that takes a service past 64 keys, adding none of them', async () => {
        const { text, projectVariables } = await prepare();

        const refused = await text(add('mysql', Array.from({ length: 65 }, (_, index) => `K${index}`)));

        expect(refused).toContain('A service has at most 64 keys (code: projectVariables.tooManyKeys)');
        expect(projectVariables.rows('shop').filter(row => row.service === 'mysql')).toEqual([]);
      });

      it('should refuse an unknown project or service and a project with no recorded preview', async () => {
        const { text, projectVariables } = await prepare();

        expect(await text(add('nope', ['A']))).toContain('Project "shop" has no service named "nope" (code: projectVariables.unknownService)');
        expect(await text(add('api', ['A'], 'missing'))).toContain('(code: preview.unknownProject)');
        expect(await text({ kind: 'project_get_variables', project: 'missing' })).toContain('(code: preview.unknownProject)');
        expect(await text({ kind: 'project_get_variables', project: 'notes' })).toContain('Project "notes" has no recorded preview (code: projectVariables.noRecordedPreview)');
        expect(await text(add('api', ['A'], 'notes'))).toContain('Project "notes" has no recorded preview (code: projectVariables.noRecordedPreview)');
        expect(projectVariables.rows('notes')).toEqual([]);
      });

      it('should refuse a role that does not record previews', async () => {
        const { text } = await prepare();

        expect(await text({ kind: 'project_get_variables', project: 'shop' }, as('CEO'))).toContain('You cannot read project variables.');
        expect(await text(add('api', ['A']), as('DEVELOPER'))).toContain('You cannot add project variables.');
      });

      it('should answer the same through the tags, whose results the agent reads before its answer', async () => {
        const { useCase } = await prepare();
        const runAgent = rs.fn(async () => 'Done.');

        const resolved = await useCase.resolve('Checking.\n<project_add_variables project="shop" service="api" keys="Token"/>', runAgent, as('TECH_LEAD'), () => false, () => undefined);

        expect(runAgent).toHaveBeenCalledWith(expect.stringContaining('- api: A (has a value), B (no value), Token (no value)'));
        expect(resolved.response).toBe('Done.');
      });
    });

    it('should fail a preview_show whose process cannot start with the error code only', async () => {
      const { useCase, projectPreviews, previewProcesses } = setup(['shop']);
      await projectPreviews.save('shop', WEB_PREVIEW);
      rs.spyOn(previewProcesses, 'start').mockImplementation(() => {
        throw Object.assign(new Error('spawn E2BIG with s3cret-value'), { code: 'E2BIG' });
      });

      const text = (await useCase.execute([{ kind: 'preview_show', project: 'shop' }], as('CEO'))).text;

      expect(text).toContain('Service "web": The preview could not start: E2BIG');
      expect(text).not.toContain('s3cret-value');
    });

    it('should run preview_show for CEO on a project or task, refuse non-CEO roles, and return failure logs', async () => {
      const { useCase, projectPreviews, previewNetwork, previewProcesses, previewFocus, artifacts, taskFolders } = setup(['shop', 'notes']);
      await projectPreviews.save('shop', WEB_PREVIEW);
      await artifacts.service.create(CONVERSATION, { type: 'task', title: 'Cart', projectName: 'shop' }, { kind: 'agent', role: 'CEO', roleName: 'CEO' });
      taskFolders.existing.add(taskFolders.resolvePath(CONVERSATION, 'T-4'));
      previewNetwork.listening.add(5200);
      previewNetwork.listening.add(5201);
      const focused: string[] = [];
      previewFocus.onFocus((event) => {
        focused.push(`${event.conversationId}:${event.project}:${event.task?.taskId ?? ''}`);
      });

      const okProject = (await useCase.execute([{ kind: 'preview_show', project: 'shop' }], as('CEO'))).text;
      const okTask = (await useCase.execute([{ kind: 'preview_show', task: 'T-4' }], as('CEO'))).text;
      const refused = (await useCase.execute([{ kind: 'preview_show', project: 'shop' }], as('DEVELOPER'))).text;

      expect(okProject).toContain('The preview "web" of shop is running and shown to the user.');
      expect(okTask).toContain('The preview "web" of shop (T-4) is running and shown to the user.');
      expect(refused).toContain('You cannot show previews.');
      expect(focused).toEqual([`${CONVERSATION}:shop:`, `${CONVERSATION}:shop:T-4`]);

      await projectPreviews.save('notes', WEB_PREVIEW);
      const failing = useCase.execute([{ kind: 'preview_show', project: 'notes', service: 'web' }], as('CEO'));
      await rs.waitFor(() => expect(previewProcesses.started.length).toBeGreaterThanOrEqual(3));
      previewProcesses.started.at(-1)!.print('Error: missing entry');
      previewProcesses.started.at(-1)!.exit(1);

      const failText = (await failing).text;
      expect(failText).toContain('Service "web": The service stopped with exit code 1 before it was ready');
      expect(failText).toContain('Error: missing entry');
    });

    it.each([
      ['tags', undefined, 'Write the <preview_show> tag again'],
      ['tools', SHOW_PREVIEW_TOOL_TIMEOUT_MS, 'Call preview_show again'],
    ] as const)('should say a preview is still starting with what it does, in the words of the %s interface, waiting as long as it allows', async (agentInterface, timeoutMs, again) => {
      const { useCase, projectPreviews, showPreview } = setup(['shop']);
      await projectPreviews.save('shop', WEB_PREVIEW);
      const show = rs.spyOn(showPreview, 'execute').mockResolvedValueOnce({ ok: true, targetLabel: 'shop', project: 'shop', service: 'web', starting: { progress: 'setup step "install" is running' } });

      const result = (await useCase.execute([{ kind: 'preview_show', project: 'shop' }], as('CEO', { agentInterface }))).text;

      expect(result).toContain(`The preview "web" of shop is still starting (setup step "install" is running); it is shown to the user and appears when ready. ${again} to keep waiting for it.`);
      expect(show.mock.calls[0]![0].timeoutMs).toBe(timeoutMs);
    });

    it('should let CEO run task_undo on a standalone direct-change task, while refusing non-CEO roles', async () => {
      const { useCase, artifacts, projectGit } = setup(['shop']);

      const created = (await useCase.execute([{ kind: 'create', type: 'task', title: 'Color', project: 'shop', sections: [] }], as('CEO'))).text;
      expect(created).toContain('id="T-4" status="ok"');

      await artifacts.service.update(CONVERSATION, 'T-4', { status: 'done', directCommits: ['abc1234'] }, { kind: 'system' });

      const forbiddenUndo = (await useCase.execute([{ kind: 'task_undo', task: 'T-4' }], as('DEVELOPER'))).text;
      expect(forbiddenUndo).toContain('You cannot undo tasks.');

      const undone = (await useCase.execute([{ kind: 'task_undo', task: 'T-4' }], as('CEO'))).text;
      expect(undone).toContain('Undid T-4 (reverted 1 commit) in project "shop" and marked it cancelled.');

      const undoAgain = (await useCase.execute([{ kind: 'task_undo', task: 'T-4' }], as('CEO'))).text;
      expect(undoAgain).toContain('status="error">\nT-4 is already cancelled.');

      await artifacts.service.update(CONVERSATION, 'T-4', { status: 'in_progress', directClaim: { baseHead: 'base1' }, directCommits: [] }, { kind: 'system' });
      projectGit.state = { kind: 'ready', head: 'h1', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, dirty: true };
      const discarded = (await useCase.execute([{ kind: 'task_undo', task: 'T-4' }], as('CEO'))).text;
      expect(discarded).toContain('Undid T-4 (discarded uncommitted changes left in the folder) in project "shop" and marked it cancelled.');

      await artifacts.service.update(CONVERSATION, 'T-4', { status: 'in_progress', directClaim: { baseHead: 'base1' }, directCommits: [] }, { kind: 'system' });
      projectGit.stashPushResult = 'stash7654321';
      projectGit.stashDropError = new Error('drop locked');
      const withLeftover = (await useCase.execute([{ kind: 'task_undo', task: 'T-4' }], as('CEO'))).text;
      expect(withLeftover).toContain('Undid T-4 (discarded uncommitted changes left in the folder) in project "shop" and marked it cancelled. A temporary copy of the unsaved changes is kept in git stash stash76.');
    });
  });
});
