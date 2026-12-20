import { AGENT_TOOLS_SERVER_NAME } from '../constants/agent-tools.constant.js';
import type { AgentSkillSummary } from '../models/agent-skill.model.js';


/**
 * The skills of a role, sent with its system prompt and again with the prompt that reaches a resumed session: their
 * content is read on demand with `skill_read`. A role that writes skills also learns that it lists and writes the
 * skills of every role.
 */
export function buildSkillCatalogPrompt(skills: readonly AgentSkillSummary[], writesSkills = false): string {
  return [
    '[SKILLS]',
    `Skills hold the detailed know-how of your role. The skills listed here are kept by the server, not in any folder, so you read one only with the \`skill_read\` tool of the \`${AGENT_TOOLS_SERVER_NAME}\` MCP server, which returns its content at once (several names in one call): before work a skill describes, read it in full. Read it again in a new session rather than relying on memory. A skill your task names is read the same way, also when it is not listed here. They add to the guidance and skills a project keeps in its own files, which you still follow.`,
    ...(writesSkills
      ? ['You also manage the skills of every role: `skill_list` lists them all with the roles whose skill list shows them, and `skill_write` creates or changes one. Before creating or changing a skill, read the skill below about writing skills.']
      : []),
    ...skills.map(skill => `- ${skill.name}: ${skill.description}`),
    '[/SKILLS]',
  ].join('\n');
}
