import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { FROZEN_STATUS } from '../../artifacts/constants/artifact-catalog.constant.js';
import type { Artifact, ArtifactActor, ArtifactChanges, ArtifactOutcome, ArtifactSection } from '../../artifacts/models/artifact.model.js';
import { IArtifactsPort } from '../../artifacts/ports/artifacts.port.js';
import { TaskFlowService } from '../../artifacts/services/task-flow.service.js';
import { SHOW_PREVIEW_TOOL_TIMEOUT_MS } from '../../preview/constants/preview-limits.constant.js';
import { ShowPreviewUseCase } from '../../preview/use-cases/show-preview.use-case.js';
import { PROJECT_TEMPLATES } from '../../projects/constants/project-templates.constant.js';
import type { RecordedProjectPreview } from '../../projects/models/project-preview-write.model.js';
import { AddVariableKeysUseCase } from '../../projects/use-cases/add-variable-keys.use-case.js';
import { CreateProjectFromTemplateUseCase } from '../../projects/use-cases/create-project-from-template.use-case.js';
import { ListVariableKeysUseCase } from '../../projects/use-cases/list-variable-keys.use-case.js';
import { ReadProjectPreviewUseCase } from '../../projects/use-cases/read-project-preview.use-case.js';
import { RecordProjectPreviewUseCase } from '../../projects/use-cases/record-project-preview.use-case.js';
import { webServices } from '../../projects/utils/project-preview.util.js';
import type { AgentInterface } from '../models/agent-interface.model.js';
import type { AgentRequest, AgentRequester } from '../models/agent-request.model.js';
import type { ResolvedResponse } from '../models/pending-request-results.model.js';
import type { SkillActivity } from '../models/turn-activity.model.js';
import { type ArtifactAccess, type ArtifactField, IAgentRegistryPort } from '../ports/agent-registry.port.js';
import { IAgentSkillsPort } from '../ports/agent-skills.port.js';
import { AgentRequestParserService } from '../services/agent-request-parser.service.js';
import { ArtifactPromptFormatterService } from '../services/artifact-prompt-formatter.service.js';
import { previewForLog } from '../utils/log-preview.util.js';
import { previewAsRequest } from '../utils/project-preview-request.util.js';
import { refusalText, variablesListText } from '../utils/project-variables-text.util.js';
import { escapeTagAttribute } from '../utils/protocol-tag.util.js';

import { UndoDirectChangeUseCase } from './undo-direct-change.use-case.js';


type Result = {
  readonly request: string;
  readonly id?: string;
  readonly ref?: string;
  readonly name?: string;
  readonly failed?: boolean;
  /** Whether a skill write created the skill. */
  readonly created?: boolean;
  readonly body: string;
};

/** A failed request is often a grammar the agent no longer has in view, which its skills hold. */
const FAILED_REQUESTS_NOTE = 'Some requests failed, for the reasons above. Before writing them again, check their grammar in your skills (the [SKILLS] list of your instructions).';

type AgentRequestResults = { readonly text: string; readonly failed: boolean };

const MAX_REQUEST_ROUNDS = 30;
/** A final answer sent back is read again from scratch, so the agent writes it whole, verdict first when its role has one. */
const WHOLE_ANSWER = 'then write your whole final answer again, opened the way your instructions say.';
const FAILED_RESPONSE_NOTE = `Some of the requests of your last response failed, so it was not taken as your final answer. Go on with your work, ${WHOLE_ANSWER}`;
const READ_RESPONSE_NOTE = `Your last response read from the board or the skills, so it was not taken as your final answer. Go on with your work with these results, ${WHOLE_ANSWER}`;
const CREATE_RESPONSE_NOTE = `Your last response created artifacts, whose ids are in these results, so it was not taken as your final answer. Go on with your work with those ids, ${WHOLE_ANSWER}`;
const REQUESTS_ONLY_NOTE = 'Your last response had only requests, so it was not taken as your final answer. Go on with your work, then write your whole final answer, opened the way your instructions say.';
/** Requests whose results the agent has no need to read, so they are carried out with the final answer they go with. */
const ANSWER_REQUESTS: readonly AgentRequest['kind'][] = ['update', 'comment', 'skill_write', 'project_set_preview'];

/** The agent that creates an artifact says what it is, whatever sections its role writes afterwards. */
const CREATOR_SECTION: ArtifactSection = 'overview';

/** Fields a coordinating agent may change on an artifact another agent holds: they steer the work without touching its content. */
const BOARD_FIELDS_WHILE_HELD: readonly ArtifactField[] = ['status', 'refinement'];


/**
 * Carries out the requests of one agent response, in order, and writes their results for that same agent. Artifact
 * requests act on the board of the conversation and are checked against the agent's access: what it may read, which
 * fields and sections it may write, and the rule that an artifact another agent holds is not changed under it. Skill
 * requests read the skills of the agent's role and, for a role that writes skills, list and write them.
 */
@Injectable()
export class RunAgentRequestsUseCase {
  private readonly logger = new Logger(RunAgentRequestsUseCase.name);

  constructor(
    @Inject(IArtifactsPort) private readonly artifacts: IArtifactsPort,
    @Inject(IAgentRegistryPort) private readonly agentRegistry: IAgentRegistryPort,
    private readonly formatter: ArtifactPromptFormatterService,
    @Inject(IAgentSkillsPort) private readonly skills: IAgentSkillsPort,
    private readonly requestParser: AgentRequestParserService,
    private readonly projects: CreateProjectFromTemplateUseCase,
    private readonly readPreview: ReadProjectPreviewUseCase,
    private readonly recordPreview: RecordProjectPreviewUseCase,
    private readonly showPreview: ShowPreviewUseCase,
    private readonly undoDirectChange: UndoDirectChangeUseCase,
    private readonly taskFlow: TaskFlowService,
    private readonly listVariableKeys: ListVariableKeysUseCase,
    private readonly addVariableKeys: AddVariableKeysUseCase,
  ) {}

  /**
   * Carries out the requests of each response before anything else reads it, so the content an agent reads never passes
   * through the CEO. A response that also has an outcome (`hasOutcome`: a delegation or questions), or whose requests
   * all succeeded and are of the kinds that go with an answer (`update`, `comment`, `skill_write`) next to its text, goes
   * on without its requests, and the results wait for the agent's next prompt. Any other response gets the results right
   * away, a creation among them since its id is something the agent must read, until a response carries no request.
   */
  async resolve(
    response: string,
    runAgent: (results: string) => Promise<string>,
    requester: AgentRequester,
    hasOutcome: (rest: string) => boolean,
    onSkill: (activity: SkillActivity) => void,
  ): Promise<ResolvedResponse> {
    let current = response;
    for (let round = 0; round < MAX_REQUEST_ROUNDS; round++) {
      const parsed = this.requestParser.parse(current);
      if (parsed.kind === 'none') {
        return { response: current };
      }
      const results = await this.execute(parsed.requests, requester, onSkill);
      const goesWithAnswer = parsed.requests.every(request => ANSWER_REQUESTS.includes(request.kind));
      if (hasOutcome(parsed.rest) || (goesWithAnswer && !results.failed && parsed.rest.length > 0)) {
        return { response: parsed.rest, requestResults: results.text };
      }
      current = await runAgent(`${results.text}\n${this.notAnAnswerNote(parsed.requests, results.failed)}`);
    }
    this.logger.warn(`[Artifact Requests Exceeded] Role=${requester.role}, Rounds=${MAX_REQUEST_ROUNDS}`);
    return { response: current };
  }

  /** Why the response was not taken: a failure first, then a read, then a creation. */
  private notAnAnswerNote(requests: readonly AgentRequest[], failed: boolean): string {
    if (failed) {
      return FAILED_RESPONSE_NOTE;
    }
    if (requests.some(request => request.kind !== 'create' && !ANSWER_REQUESTS.includes(request.kind))) {
      return READ_RESPONSE_NOTE;
    }
    return requests.some(request => request.kind === 'create') ? CREATE_RESPONSE_NOTE : REQUESTS_ONLY_NOTE;
  }

  /** `onSkill` hears each skill read or written, for the channel to show it. */
  async execute(requests: readonly AgentRequest[], requester: AgentRequester, onSkill?: (activity: SkillActivity) => void): Promise<AgentRequestResults> {
    const access = this.agentRegistry.getArtifactAccess(requester.role);
    const refs = new Map<string, string>();
    const results: Result[] = [];
    for (const request of requests) {
      results.push(await this.carryOut(request, requester, access, refs, onSkill));
    }
    const failures = results.filter(result => result.failed);
    for (const failure of failures) {
      this.logFailure(requester, failure);
    }
    this.logger.log(`[Agent Requests] Conversation=${requester.conversationId}, Role=${requester.role}, Requests=${requests.length}, Failed=${failures.length}`);
    const text = [
      '<request_results>',
      ...results.map(result => this.formatResult(result)),
      '</request_results>',
      ...(failures.length > 0 ? [FAILED_REQUESTS_NOTE] : []),
    ].join('\n');
    return { text, failed: failures.length > 0 };
  }

  /**
   * Carries out one request on its own, as a tool call does, with the checks and results of the same request written
   * as a tag. A `ref` names nothing here, since no other request comes with it.
   */
  async executeOne(request: AgentRequest, requester: AgentRequester, onSkill?: (activity: SkillActivity) => void): Promise<{ readonly body: string; readonly failed: boolean }> {
    const result = await this.carryOut(request, requester, this.agentRegistry.getArtifactAccess(requester.role), new Map(), onSkill);
    if (result.failed) {
      this.logFailure(requester, result);
    }
    return { body: result.body, failed: result.failed === true };
  }

  private async carryOut(
    request: AgentRequest,
    requester: AgentRequester,
    access: ArtifactAccess,
    refs: Map<string, string>,
    onSkill: ((activity: SkillActivity) => void) | undefined,
  ): Promise<Result> {
    const result = await this.run(request, requester, access, refs);
    if (request.kind === 'skill_read' || request.kind === 'skill_write') {
      onSkill?.(this.skillActivity(request, result));
    }
    return result;
  }

  private logFailure({ role }: AgentRequester, failure: Result): void {
    this.logger.warn(`[Agent Request Failed] Role=${role}, Request=${failure.request}${failure.id ? `, Id=${failure.id}` : ''}, Reason="${previewForLog(failure.body)}"`);
  }

  private async run(request: AgentRequest, requester: AgentRequester, access: ArtifactAccess, refs: Map<string, string>): Promise<Result> {
    switch (request.kind) {
      case 'invalid':
        return { request: 'invalid', failed: true, body: `${request.reason} (in ${request.tag})` };
      case 'list':
        return this.list(request, requester, access, refs);
      case 'read':
        return this.read(request, requester, access);
      case 'create':
        return this.create(request, requester, access, refs);
      case 'update':
        return this.update(request, requester, access, refs);
      case 'skill_read':
        return this.readSkills(request, requester);
      case 'skill_list':
        return this.listSkills(requester);
      case 'skill_write':
        return this.writeSkill(request, requester);
      case 'project_create':
        return this.createProject(request, requester);
      case 'project_get_preview':
        return this.getProjectPreview(request, requester);
      case 'project_set_preview':
        return this.setProjectPreview(request, requester);
      case 'project_get_variables':
        return this.getProjectVariables(request, requester);
      case 'project_add_variables':
        return this.addProjectVariables(request, requester);
      case 'preview_show':
        return this.runPreviewShow(request, requester);
      case 'task_undo':
        return this.runTaskUndo(request, requester, access);
      default:
        return this.comment(request, requester, access);
    }
  }

  private skillActivity(request: Extract<AgentRequest, { kind: 'skill_read' | 'skill_write' }>, result: Result): SkillActivity {
    const base = { kind: 'skill' as const, id: randomUUID() };
    const outcome = result.failed ? { status: 'failed' as const, error: result.body } : { status: 'completed' as const };
    return request.kind === 'skill_read'
      ? { ...base, action: 'read', names: request.names, ...outcome }
      : { ...base, action: 'write', names: [request.name], ...outcome, ...(result.created !== undefined ? { created: result.created } : {}) };
  }

  private async readSkills({ names }: Extract<AgentRequest, { kind: 'skill_read' }>, { role, agentInterface = 'tags' }: AgentRequester): Promise<Result> {
    const name = names.join(',');
    const bodies: string[] = [];
    for (const requested of names) {
      const skill = await this.skills.read(role, requested, agentInterface);
      if (!skill) {
        const available = (await this.skills.list(role)).map(summary => summary.name);
        const known = available.length > 0 ? `Your skills are: ${available.join(', ')}.` : 'Your role has no skills.';
        return { request: 'skill_read', name, failed: true, body: `Unknown skill "${requested}". ${known}` };
      }
      bodies.push(`# Skill: ${skill.name}\n\n${skill.content}`);
    }
    return { request: 'skill_read', name, body: bodies.join('\n\n---\n\n') };
  }

  private async listSkills({ role }: AgentRequester): Promise<Result> {
    if (!this.skills.writesSkills(role)) {
      return { request: 'skill_list', failed: true, body: 'Listing the skills of every role is reserved to the agents that write skills.' };
    }
    const skills = await this.skills.listAll();
    const lines = skills.map(skill => `- ${skill.name} (${skill.builtIn ? 'built-in' : 'user'}; roles: ${skill.roles.join(', ')}): ${skill.description}`);
    return { request: 'skill_list', body: lines.length > 0 ? lines.join('\n') : 'There are no skills.' };
  }

  private async writeSkill({ name, description, roles, content }: Extract<AgentRequest, { kind: 'skill_write' }>, { role }: AgentRequester): Promise<Result> {
    const result = await this.skills.write(role, { name, description, roles, content });
    if (!result.ok) {
      return { request: 'skill_write', name, failed: true, body: result.error };
    }
    const action = result.created ? 'Created' : 'Updated';
    return { request: 'skill_write', name, created: result.created, body: `${action} skill "${name}" for ${roles.join(', ')}. Agents of those roles see it in their skill catalog from their next delegation, and its content applies the next time it is read.` };
  }

  private async createProject({ name, template }: Extract<AgentRequest, { kind: 'project_create' }>, { role }: AgentRequester): Promise<Result> {
    if (!this.agentRegistry.getProjectAccess(role).create) {
      return { request: 'project_create', name, failed: true, body: 'You cannot create projects from a template.' };
    }
    const result = await this.projects.execute({ name, template, runSetup: false });
    return result.ok
      ? {
        request: 'project_create',
        name: result.project,
        body: `Created project "${result.project}" from template "${template}". ${PROJECT_TEMPLATES[template].description} Read the project's AGENTS.md before planning work in it.`,
      }
      : { request: 'project_create', name, failed: true, body: result.error };
  }

  private async getProjectPreview(request: Extract<AgentRequest, { kind: 'project_get_preview' }>, { role, agentInterface }: AgentRequester): Promise<Result> {
    const fail = (body: string): Result => ({ request: 'project_get_preview', name: request.project, failed: true, body });
    if (!this.agentRegistry.getProjectAccess(role).setPreview) {
      return fail('You cannot read project previews.');
    }
    const recorded = await this.readPreview.execute(request.project);
    return recorded.ok
      ? { request: 'project_get_preview', name: request.project, body: recordedPreviewText(request.project, recorded, agentInterface) }
      : fail(recorded.error);
  }

  private async setProjectPreview(request: Extract<AgentRequest, { kind: 'project_set_preview' }>, { role, agentInterface }: AgentRequester): Promise<Result> {
    const fail = (body: string): Result => ({ request: 'project_set_preview', name: request.project, failed: true, body });
    if (!this.agentRegistry.getProjectAccess(role).setPreview) {
      return fail('You cannot record project previews.');
    }
    const outcome = await this.recordPreview.execute({ project: request.project, revision: request.revision, preview: request.preview });
    switch (outcome.outcome) {
      case 'refused':
        return fail(outcome.error);
      case 'invalid':
        return fail(`Invalid preview:\n${outcome.issues.map(issue => `- ${issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''}${issue.reason}`).join('\n')}`);
      case 'conflict':
        return fail(`The preview of project "${request.project}" is not the one you read: it was recorded or edited since, and nothing was recorded. ${recordedPreviewText(request.project, outcome, agentInterface)}`);
      case 'saved': {
        const previews = webServices(outcome.preview).map(service => service.name);
        const opens = previews.length > 0 ? `The user can open ${previews.map(name => `"${name}"`).join(', ')}.` : 'No service shows a page, so the user has no preview to open.';
        return { request: 'project_set_preview', name: request.project, body: `Recorded the preview of project "${request.project}". ${opens} Its running previews stopped and start again with it when opened. Its revision is "${outcome.revision}": record later changes at it.` };
      }
    }
  }

  private async getProjectVariables({ project }: Extract<AgentRequest, { kind: 'project_get_variables' }>, { role }: AgentRequester): Promise<Result> {
    const fail = (body: string): Result => ({ request: 'project_get_variables', name: project, failed: true, body });
    if (!this.agentRegistry.getProjectAccess(role).setPreview) {
      return fail('You cannot read project variables.');
    }
    const listed = await this.listVariableKeys.execute(project);
    return listed.ok
      ? { request: 'project_get_variables', name: project, body: variablesListText(project, listed.services) }
      : fail(refusalText(listed));
  }

  private async addProjectVariables({ project, service, keys }: Extract<AgentRequest, { kind: 'project_add_variables' }>, { role }: AgentRequester): Promise<Result> {
    const fail = (body: string): Result => ({ request: 'project_add_variables', name: project, failed: true, body });
    if (!this.agentRegistry.getProjectAccess(role).setPreview) {
      return fail('You cannot add project variables.');
    }
    const added = await this.addVariableKeys.execute({ project, service, keys });
    return added.ok
      ? { request: 'project_add_variables', name: project, body: variablesListText(project, [{ service, keys: added.keys }]) }
      : fail(refusalText(added));
  }

  private async runPreviewShow(request: Extract<AgentRequest, { kind: 'preview_show' }>, { role, conversationId, agentInterface = 'tags' }: AgentRequester): Promise<Result> {
    const targetName = request.task ?? request.project ?? '';
    if (!this.agentRegistry.getProjectAccess(role).showPreview) {
      return { request: 'preview_show', name: targetName, failed: true, body: 'You cannot show previews.' };
    }
    const outcome = await this.showPreview.execute({
      conversationId,
      project: request.project,
      taskId: request.task,
      service: request.service,
      ...(agentInterface === 'tools' && { timeoutMs: SHOW_PREVIEW_TOOL_TIMEOUT_MS }),
    });
    if (outcome.ok) {
      return {
        request: 'preview_show',
        name: targetName,
        body: outcome.starting
          ? `The preview "${outcome.service}" of ${outcome.targetLabel} is still starting (${outcome.starting.progress}); it is shown to the user and appears when ready. ${agentInterface === 'tools' ? 'Call preview_show again' : 'Write the <preview_show> tag again'} to keep waiting for it.`
          : `The preview "${outcome.service}" of ${outcome.targetLabel} is running and shown to the user.`,
      };
    }
    const tail = outcome.logs && outcome.logs.length > 0 ? `\n${outcome.logs.slice(-10).join('\n')}` : '';
    return {
      request: 'preview_show',
      name: targetName,
      failed: true,
      body: `${outcome.error}${tail}`,
    };
  }

  private async runTaskUndo(
    request: Extract<AgentRequest, { kind: 'task_undo' }>,
    requester: AgentRequester,
    access: ArtifactAccess,
  ): Promise<Result> {
    if (!access.undo) {
      return { request: 'task_undo', id: request.task, failed: true, body: 'You cannot undo tasks.' };
    }
    const outcome = await this.undoDirectChange.execute({
      conversationId: requester.conversationId,
      taskId: request.task,
    });
    if (!outcome.ok) {
      return { request: 'task_undo', id: request.task, failed: true, body: outcome.error };
    }
    const parts: string[] = [];
    if (outcome.commitCount > 0) {
      parts.push(`reverted ${outcome.commitCount} ${outcome.commitCount === 1 ? 'commit' : 'commits'}`);
    }
    if (outcome.discardedChanges) {
      parts.push('discarded uncommitted changes left in the folder');
    }
    const detail = parts.length > 0 ? ` (${parts.join(' and ')})` : ' (released the project folder)';
    const stashNote = outcome.leftoverStash
      ? ` A temporary copy of the unsaved changes is kept in git stash ${outcome.leftoverStash.slice(0, 7)}.`
      : '';
    return {
      request: 'task_undo',
      id: request.task,
      body: `Undid ${request.task}${detail} in project "${outcome.projectName}" and marked it cancelled.${stashNote}`,
    };
  }

  private async list(request: Extract<AgentRequest, { kind: 'list' }>, { conversationId }: AgentRequester, access: ArtifactAccess, refs: Map<string, string>): Promise<Result> {
    const types = access.scope === 'task' ? ['task' as const] : request.types;
    const parentId = request.parent === undefined || request.parent === null ? request.parent : this.resolveRef(request.parent, refs);
    const listed = await this.artifacts.list(conversationId, {
      ...(types ? { types } : {}),
      ...(request.statuses ? { statuses: request.statuses } : {}),
      ...(parentId !== undefined ? { parentId } : {}),
      ...(request.project ? { projectName: request.project } : {}),
    });
    const all = await this.artifacts.list(conversationId, { statuses: 'all' });
    return { request: 'list', body: this.formatter.list(listed, all, await this.taskFlow.flowsOf(conversationId, all)) };
  }

  private async read(request: Extract<AgentRequest, { kind: 'read' }>, { conversationId }: AgentRequester, access: ArtifactAccess): Promise<Result> {
    if (request.tree && access.scope !== 'tree') {
      return { request: 'read', id: request.ids.join(','), failed: true, body: 'Reading a whole feature with its tasks is reserved to the agents that manage the board. Read the artifacts one at a time.' };
    }
    const all = await this.artifacts.list(conversationId, { statuses: 'all' });
    const flows = await this.taskFlow.flowsOf(conversationId, all);
    const bodies: string[] = [];
    for (const id of request.ids) {
      const artifact = all.find(candidate => candidate.id === id);
      const refusal = !artifact ? `Unknown artifact "${id}".` : this.readRefusal(artifact, access);
      if (refusal) {
        return { request: 'read', id: request.ids.join(','), failed: true, body: refusal };
      }
      bodies.push(this.formatter.detail(artifact!, all, flows, request.tree));
    }
    return { request: 'read', id: request.ids.join(','), body: bodies.join('\n\n---\n\n') };
  }

  private async create(request: Extract<AgentRequest, { kind: 'create' }>, requester: AgentRequester, access: ArtifactAccess, refs: Map<string, string>): Promise<Result> {
    const ref = request.ref;
    const fail = (body: string): Result => ({ request: 'create', ...(ref ? { ref } : {}), failed: true, body });
    if (!access.create) {
      return fail('You cannot create artifacts.');
    }
    const writable: readonly ArtifactSection[] = [...access.sections, CREATOR_SECTION];
    const forbidden = request.sections.map(change => change.section).filter(section => !writable.includes(section));
    if (forbidden.length > 0) {
      return fail(`You cannot write the sections ${forbidden.join(', ')}.`);
    }
    if (request.refinement && !access.fields.includes('refinement')) {
      return fail('You cannot set the refinement states.');
    }
    const outcome = await this.artifacts.create(requester.conversationId, {
      type: request.type,
      title: request.title,
      ...(request.parent !== undefined ? { parentId: request.parent === null ? null : this.resolveRef(request.parent, refs) } : {}),
      ...(request.project ? { projectName: request.project } : {}),
      ...(request.projects ? { projectNames: request.projects } : {}),
      ...(request.dependsOn ? { dependsOn: request.dependsOn.map(id => this.resolveRef(id, refs)) } : {}),
      ...(request.refinement ? { refinement: request.refinement } : {}),
      sections: Object.fromEntries(request.sections.map(change => [change.section, change.content])),
    }, this.actorOf(requester));
    if (!outcome.ok) {
      return fail(outcome.error);
    }
    if (ref) {
      refs.set(ref, outcome.artifact.id);
    }
    return { request: 'create', id: outcome.artifact.id, ...(ref ? { ref } : {}), body: `Created ${outcome.artifact.type} ${outcome.artifact.id} "${outcome.artifact.title}" in ${this.projectsOf(outcome.artifact)}, status ${outcome.artifact.status}.` };
  }

  private projectsOf({ projectNames }: Artifact): string {
    return `${projectNames.length === 1 ? 'project' : 'projects'} ${projectNames.join(', ')}`;
  }

  private async update(request: Extract<AgentRequest, { kind: 'update' }>, requester: AgentRequester, access: ArtifactAccess, refs: Map<string, string>): Promise<Result> {
    const id = this.resolveRef(request.id, refs);
    const fail = (body: string): Result => ({ request: 'update', id, failed: true, body });
    const artifact = await this.artifacts.get(requester.conversationId, id);
    if (!artifact) {
      return fail(`Unknown artifact "${id}".`);
    }
    const fields = this.fieldsOf(request);
    const refusal = this.frozenRefusal(artifact, request)
      ?? this.writeRefusal(artifact, requester, access, fields, request.sections.length > 0)
      ?? this.forbiddenWrites(request, access, fields);
    if (refusal) {
      return fail(refusal);
    }
    const changes: ArtifactChanges = {
      ...(request.title !== undefined ? { title: request.title } : {}),
      ...(request.status !== undefined ? { status: request.status } : {}),
      ...(request.parent !== undefined ? { parentId: request.parent === null ? null : this.resolveRef(request.parent, refs) } : {}),
      ...(request.project ? { projectName: request.project } : {}),
      ...(request.projects ? { projectNames: request.projects } : {}),
      ...(request.dependsOn !== undefined ? { dependsOn: request.dependsOn.map(dependency => this.resolveRef(dependency, refs)) } : {}),
      ...(request.refinement ? { refinement: request.refinement } : {}),
      ...(request.branch !== undefined ? { branch: request.branch } : {}),
      ...(request.note ? { note: request.note } : {}),
      sections: request.sections,
      pullRequests: request.pullRequests,
    };
    return this.outcomeResult('update', id, await this.artifacts.update(requester.conversationId, id, changes, this.actorOf(requester)), 'Updated');
  }

  private async comment(request: Extract<AgentRequest, { kind: 'comment' }>, requester: AgentRequester, access: ArtifactAccess): Promise<Result> {
    const artifact = await this.artifacts.get(requester.conversationId, request.id);
    const refusal = !artifact ? `Unknown artifact "${request.id}".` : this.readRefusal(artifact, access);
    if (refusal) {
      return { request: 'comment', id: request.id, failed: true, body: refusal };
    }
    return this.outcomeResult('comment', request.id, await this.artifacts.comment(requester.conversationId, request.id, request.text, this.actorOf(requester)), 'Commented on');
  }

  private outcomeResult(request: string, id: string, outcome: ArtifactOutcome, verb: string): Result {
    return outcome.ok
      ? { request, id, body: `${verb} ${id}; its status is ${outcome.artifact.status}.` }
      : { request, id, failed: true, body: outcome.error };
  }

  private readRefusal(artifact: Artifact, access: ArtifactAccess): string | undefined {
    return access.scope === 'task' && artifact.type !== 'task'
      ? `${artifact.id} is a ${artifact.type}; you work on tasks only.`
      : undefined;
  }

  /** The server freezes a task that loops between agents, and only the user takes it out. */
  private frozenRefusal(artifact: Artifact, request: Extract<AgentRequest, { kind: 'update' }>): string | undefined {
    if (request.status === FROZEN_STATUS) {
      return 'Only the server freezes an artifact. Set blocked to hold it yourself.';
    }
    return artifact.status === FROZEN_STATUS && request.status !== undefined
      ? `${artifact.id} is frozen after too many delegations, and only the user takes it out. Tell the user what is going wrong with it.`
      : undefined;
  }

  private writeRefusal(
    artifact: Artifact,
    requester: AgentRequester,
    access: ArtifactAccess,
    fields: readonly string[],
    writesSections: boolean,
  ): string | undefined {
    if (access.scope === 'task' && artifact.id !== requester.artifactId) {
      return requester.artifactId
        ? `You may change only ${requester.artifactId}, the artifact you were delegated.`
        : 'You may change only the artifact you were delegated, and this task delegated none.';
    }
    const holder = artifact.assignee;
    if (!holder || holder.delegationId === requester.delegationId) {
      return undefined;
    }
    const steersOnly = access.scope === 'board' && !writesSections && fields.every(field => BOARD_FIELDS_WHILE_HELD.includes(field as ArtifactField));
    return steersOnly
      ? undefined
      : `${artifact.id} is with ${holder.roleName} (${holder.role}) right now, and an artifact is changed only by the agent holding it. Comment on it instead, or wait until it is released.`;
  }

  private forbiddenWrites(request: Extract<AgentRequest, { kind: 'update' }>, access: ArtifactAccess, fields: readonly string[]): string | undefined {
    const forbiddenFields = fields.filter(field => !access.fields.includes(field as ArtifactField));
    if (forbiddenFields.length > 0) {
      return `You cannot change ${forbiddenFields.join(', ')}.`;
    }
    const forbiddenSections = request.sections.map(change => change.section).filter(section => !access.sections.includes(section));
    return forbiddenSections.length > 0 ? `You cannot write the sections ${forbiddenSections.join(', ')}.` : undefined;
  }

  private fieldsOf(request: Extract<AgentRequest, { kind: 'update' }>): ArtifactField[] {
    const fields: ArtifactField[] = [];
    const present: readonly [boolean, ArtifactField][] = [
      [request.title !== undefined, 'title'],
      [request.status !== undefined, 'status'],
      [request.parent !== undefined, 'parent'],
      [request.project !== undefined || request.projects !== undefined, 'project'],
      [request.dependsOn !== undefined, 'depends_on'],
      [request.refinement !== undefined, 'refinement'],
      [request.branch !== undefined, 'branch'],
      [request.pullRequests.length > 0, 'pull_requests'],
    ];
    for (const [given, field] of present) {
      if (given) {
        fields.push(field);
      }
    }
    return fields;
  }

  /** A `ref` names an artifact created earlier in the same response. */
  private resolveRef(idOrRef: string, refs: ReadonlyMap<string, string>): string {
    return refs.get(idOrRef) ?? idOrRef;
  }

  private actorOf({ role, roleName }: AgentRequester): ArtifactActor {
    return { kind: 'agent', role, roleName };
  }

  private formatResult({ request, id, ref, name, failed, body }: Result): string {
    const attributes = [
      `request="${request}"`,
      ...(id ? [`id="${escapeTagAttribute(id)}"`] : []),
      ...(ref ? [`ref="${escapeTagAttribute(ref)}"`] : []),
      ...(name ? [`name="${escapeTagAttribute(name)}"`] : []),
      `status="${failed ? 'error' : 'ok'}"`,
    ].join(' ');
    return `<request_result ${attributes}>\n${body}\n</request_result>`;
  }
}

/** What a project's preview holds now, as the request that records it unchanged, or that none is recorded. */
function recordedPreviewText(project: string, recorded: RecordedProjectPreview, agentInterface: AgentInterface = 'tags'): string {
  const form = agentInterface === 'tools'
    ? 'as the input of project_set_preview that records it unchanged'
    : 'as the attributes of the <project_set_preview>, <setup> and <service> tags that record it unchanged (depends_on comma-separated)';
  return recorded.preview === null
    ? `Project "${project}" has no preview recorded: record one without a revision.`
    : `The recorded preview of project "${project}", ${form}:\n\n\`\`\`json\n${JSON.stringify(previewAsRequest(project, recorded.revision, recorded.preview), null, 2)}\n\`\`\``;
}
