import {
  ARTIFACT_SECTION_TITLES,
  ARTIFACT_SECTIONS,
  ARTIFACT_STATUSES,
  REFINEMENT_KINDS,
  REFINEMENT_STATES,
} from '../../artifacts/constants/artifact-catalog.constant.js';
import { AGENT_TOOLS_SERVER_NAME } from '../../orchestrator/constants/agent-tools.constant.js';
import type { ArtifactAccess } from '../../orchestrator/ports/agent-registry.port.js';
import { SKILL_NAMES } from '../constants/skill-names.constant.js';
import type { AgentSkillDefinition } from '../models/agent-skill-definition.model.js';


const STATUS_RULE = 'the server sets the status a delegation or a verdict leaves, so set one only for a decision; `frozen` is set by the server on a task that went through too many delegations, and only the user takes a task out of it';

/** The board and how the reader works on it, written for its access; its system prompt carries it in brief. */
export const BOARD_REQUESTS_SKILL: AgentSkillDefinition = {
  name: SKILL_NAMES.boardRequests,
  description: 'The board in full, written for your role: listing, dependencies, statuses, refinements, creating several artifacts at once and what each field holds. Your instructions already cover reading, updating and commenting on the task you hold. Read it only for something beyond them.',
  roles: ['GIT_OPS', 'PRODUCT_OWNER', 'UX_DESIGNER', 'TECH_LEAD', 'DEVELOPER', 'CODE_REVIEWER', 'QA'],
  buildContent: ({ artifacts }) => `# Board Requests\n\n${buildBoardRequestsBody(artifacts)}`,
};

/**
 * The board and how one role works on it, written from what it may do. The tool schemas carry the arguments, so it
 * says what each tool is for and the rules of the fields.
 */
export function buildBoardRequestsBody(access: ArtifactAccess): string {
  return `${buildModel()}

${buildTools(access)}

${buildRules(access)}`;
}

function buildModel(): string {
  return `The work of this conversation lives on a board of artifacts. A feature groups the tasks of one initiative; a task is the unit one agent works on, inside a feature or on its own. A feature links one or more project folders of the workspace root, and a task works in exactly one of them. A project folder may hold several nested git repositories, and a task in it may change any of them. An initiative across several projects, such as a separate backend and frontend, is one feature linking them, never one feature per project. Every artifact has an id such as \`F-1\` or \`T-3\`, a status (${ARTIFACT_STATUSES.join(', ')}), the ${REFINEMENT_KINDS.join(', ')} refinement states (${REFINEMENT_STATES.join(', ')}), dependencies on its siblings (a feature on other features, a task on the other tasks of its feature, a standalone task on other standalone tasks), a branch, pull requests, comments, and content split in sections:
${ARTIFACT_SECTIONS.map(section => `- \`${section}\`: ${ARTIFACT_SECTION_TITLES[section]}`).join('\n')}`;
}

function buildTools(access: ArtifactAccess): string {
  const lines = [
    `You read and change the board with the tools of the \`${AGENT_TOOLS_SERVER_NAME}\` MCP server, during your turn and before your final answer. Each call answers at once with its result: what you read, the id of what you created, or the reason the board refused the call, which you correct before going on. Their schemas give the arguments.`,
    '',
    '#### Tools',
    access.scope === 'task'
      ? '- `artifact_list` and `artifact_read` find and read the tasks of the board, such as the tasks yours depends on.'
      : `- \`artifact_list\` lists artifacts one line each, and \`artifact_read\` reads them in full: a feature comes with the list of its tasks${access.scope === 'tree' ? ', or with the full content of every task under it when read as a tree' : ''}.`,
    ...(access.create ? ['- `artifact_create` returns the id of the new artifact, which the `parent` and `depends_on` of the next creations take. The `overview` of what you create is yours to write. A task that owes no refinement starts `ready`; anything else starts in the `backlog`.'] : []),
    ...(access.sections.length > 0 || access.fields.length > 0 ? [buildUpdateTool(access)] : []),
    '- `artifact_comment` adds a comment to the artifact, kept in its history and shown to whoever reads it.',
  ];
  return lines.join('\n');
}

function buildUpdateTool(access: ArtifactAccess): string {
  const status = access.fields.includes('status') ? ` ${STATUS_RULE.charAt(0).toUpperCase()}${STATUS_RULE.slice(1)}.` : '';
  return `- \`artifact_update\` changes an artifact: give only what changes.${status}`;
}

function buildRules(access: ArtifactAccess): string {
  const rules = [
    '#### Rules',
    ...(access.sections.length > 0 ? [`- Sections you write: ${access.sections.map(section => `\`${section}\``).join(', ')}. The others belong to other agents; read them, and comment when you disagree.`] : ['- You write no section. Record what the next agent must know as a comment on the artifact.']),
    ...(access.fields.length > 0 ? [`- Fields you change: ${access.fields.join(', ')}.`] : []),
    access.scope === 'task'
      ? '- You read tasks only, and you change only the task you were delegated, whose content opens your prompt in a `[DELEGATED_ARTIFACT]` block. Read the tasks it depends on when they matter to your work.'
      : `- An artifact delegated to an agent is held by it until the agent finishes, and an artifact is with one agent at a time. Meanwhile you ${access.scope === 'board' ? 'change only its status and refinement states' : 'cannot change it'}; comment instead.`,
    ...(access.scope === 'tree' ? ['- When you were delegated an artifact, its content opens your prompt in a `[DELEGATED_ARTIFACT]` block, and you hold it while you work.'] : []),
    '- Write Markdown in sections and comments as you would in a document, self-contained: whoever reads an artifact does not see this conversation.',
  ];
  return rules.join('\n');
}
