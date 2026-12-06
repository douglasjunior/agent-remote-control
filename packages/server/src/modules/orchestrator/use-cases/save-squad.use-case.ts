import { failureOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { AgentProfileSettings } from '../models/agent-settings.model.js';
import type { SaveSquadInput, SaveSquadResult } from '../models/squad.model.js';
import { ISquadStorePort } from '../ports/squad-store.port.js';
import { AgentProfileResolverService } from '../services/agent-profile-resolver.service.js';
import { AgentProfilesService } from '../services/agent-profiles.service.js';


/**
 * Creates or replaces a squad. Every profile is checked like a profile set on a conversation, so its agent must be
 * installed now; a conversation that applies the squad later takes it even when the agent is gone by then.
 */
@Injectable()
export class SaveSquadUseCase {
  private readonly logger = new Logger(SaveSquadUseCase.name);

  constructor(
    @Inject(ISquadStorePort) private readonly squads: ISquadStorePort,
    private readonly resolver: AgentProfileResolverService,
    private readonly profiles: AgentProfilesService,
  ) {}

  async execute(input: SaveSquadInput): Promise<SaveSquadResult> {
    const name = input.name.trim();
    if (name === '') {
      return { ok: false, ...failureOf('squad.nameMissing') };
    }
    const roles = Object.keys(input.profiles);
    if (roles.length === 0) {
      return { ok: false, ...failureOf('squad.profileMissing') };
    }
    const team = this.profiles.listRoles();
    if (roles.some(role => !team.some(known => known.role === role))) {
      return { ok: false, ...failureOf('squad.unknownRole') };
    }

    const resolved = await Promise.all(
      team
        .filter(({ role }) => input.profiles[role] !== undefined)
        .map(async ({ role, roleName }) => ({
          role,
          roleName,
          resolution: await this.resolver.resolve(input.profiles[role]!),
        })),
    );
    const profiles: Record<string, AgentProfileSettings> = {};
    for (const { role, roleName, resolution } of resolved) {
      if (!resolution.ok) {
        return { ok: false, ...failureOf('squad.roleProblem', { roleName, detail: resolution.error, ...(resolution.code && { detailCode: resolution.code, ...resolution.params }) }) };
      }
      profiles[role] = resolution.profile;
    }

    const description = input.description?.trim();
    const outcome = await this.squads.save({
      ...(input.id !== undefined && { id: input.id }),
      name,
      ...(description && { description }),
      isDefault: input.isDefault,
      profiles,
    });
    if (!outcome.ok) {
      return { ok: false, ...(outcome.reason === 'name-taken' ? failureOf('squad.nameTaken', { name }) : failureOf('squad.unknown')) };
    }
    this.logger.log(`[Squad Saved] ${outcome.squad.name}`);
    return outcome;
  }
}
