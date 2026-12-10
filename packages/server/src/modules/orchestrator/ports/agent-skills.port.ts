import type { AgentInterface } from '../models/agent-interface.model.js';
import type { AgentSkill, AgentSkillInput, AgentSkillListing, AgentSkillSummary, AgentSkillWriteResult } from '../models/agent-skill.model.js';


/**
 * The skills of each role: the catalog goes with the role's system prompt, and an agent reads a skill in full, written
 * for the interface of its session, when its description matches the work at hand or its task names it; any skill
 * reads by name, listed for the role or not. A role that writes skills lists them all with their roles and writes the
 * user's skills; a channel lists and reads them all for the user.
 */
export interface IAgentSkillsPort {
  list(role: string): Promise<readonly AgentSkillSummary[]>;
  read(role: string, name: string, agentInterface: AgentInterface): Promise<AgentSkill | undefined>;
  /** Every skill with the roles whose catalog lists it. */
  listAll(): Promise<readonly AgentSkillListing[]>;
  /** Any skill, built for the first of its `roles` on the tags interface. */
  readAny(name: string): Promise<(AgentSkill & AgentSkillListing) | undefined>;
  writesSkills(role: string): boolean;
  write(role: string, skill: AgentSkillInput): Promise<AgentSkillWriteResult>;
  /** Deletes the user skill of that name, for a channel acting for the user; `false` when there is none. */
  deleteUserSkill(name: string): Promise<boolean>;
}

export const IAgentSkillsPort = Symbol('IAgentSkillsPort');
