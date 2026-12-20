import { AGENT_TOOLS_SERVER_NAME } from '../../orchestrator/constants/agent-tools.constant.js';
import type { ArtifactAccess } from '../../orchestrator/ports/agent-registry.port.js';
import { SKILL_NAMES } from '../constants/skill-names.constant.js';


/**
 * The board in brief, for the system prompt of an executor: what it holds, the tools the role uses in most tasks, what
 * it may write, and the skill with the rest. The tool schemas carry the arguments.
 */
export function buildArtifactProtocolBrief(access: ArtifactAccess): string {
  const lines = [
    '### The Board',
    'The work of this conversation lives on a board of artifacts: features grouping the tasks of one initiative, and tasks, the unit one agent works on. Each has an id (`F-1`, `T-3`), a status, a branch, pull requests, comments, and its content in Markdown sections. The board is the memory of the team: whoever works on an artifact after you starts from what is written on it and never sees this session.',
    boardTools(access),
    access.sections.length > 0
      ? `- Sections you write: ${access.sections.map(section => `\`${section}\``).join(', ')}${access.create && !access.sections.includes('overview') ? ', and the `overview` of an artifact you create' : ''}.${access.fields.length > 0 ? ` Fields you change: ${access.fields.join(', ')}.` : ''}`
      : `- You write no section${access.fields.length > 0 ? `; fields you change: ${access.fields.join(', ')}` : ''}. Record what the next agent must know as a comment.`,
    access.scope === 'task'
      ? '- You read tasks only and change only the task you were delegated, whose content opens your prompt in a `[DELEGATED_ARTIFACT]` block.'
      : '- An artifact another agent holds is not changed under you; comment on it instead.',
    `- Listing, dependencies, statuses, refinements and what each field holds are in the \`${SKILL_NAMES.boardRequests}\` skill, written for your role: read it before a call you are not sure of.`,
  ];
  return lines.join('\n');
}

function boardTools(access: ArtifactAccess): string {
  const tools = [
    'artifact_read',
    ...(access.sections.length > 0 || access.fields.length > 0 ? ['artifact_update'] : []),
    ...(access.create ? ['artifact_create'] : []),
    'artifact_comment',
  ];
  return `You read and change it with the tools of the \`${AGENT_TOOLS_SERVER_NAME}\` MCP server (${tools.map(tool => `\`${tool}\``).join(', ')}), which you call during your turn and which answer at once. Write to the board before your final answer, which ends your turn. A call the board refuses returns the reason: correct it before you go on.`;
}
