import { failureOf, messageOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import type { Artifact, ArtifactActor, ArtifactChangeEvent, ArtifactRemoval } from '../models/artifact.model.js';
import { IArtifactStorePort } from '../ports/artifact-store.port.js';
import { ArtifactDerivationService } from '../services/artifact-derivation.service.js';
import { ArtifactEventsService } from '../services/artifact-events.service.js';
import { ArtifactHistoryService } from '../services/artifact-history.service.js';


/**
 * The artifacts that depended on the removed one lose that dependency, and their history says why. The feature of a
 * removed task settles the status it derives from the tasks left.
 */
@Injectable()
export class DeleteArtifactUseCase {
  constructor(
    @Inject(IArtifactStorePort) private readonly store: IArtifactStorePort,
    private readonly history: ArtifactHistoryService,
    private readonly events: ArtifactEventsService,
    private readonly derivation: ArtifactDerivationService,
  ) {}

  async execute(conversationId: string, id: string, actor: ArtifactActor): Promise<ArtifactRemoval> {
    const outcome = await this.store.transaction(conversationId, (transaction): ArtifactRemoval & { readonly events?: readonly ArtifactChangeEvent[] } => {
      const current = transaction.find(id);
      if (!current) {
        return { ok: false, ...failureOf('artifact.unknown', { id }) };
      }
      const children = transaction.list().filter(artifact => artifact.parentId === id);
      if (children.length > 0) {
        return { ok: false, ...failureOf('artifact.deleteHasChildren', { id, children: children.map(child => child.id).join(', ') }) };
      }
      if (current.assignee) {
        return { ok: false, ...failureOf('artifact.deleteHeld', { id, roleName: current.assignee.roleName }) };
      }
      transaction.remove(id);
      const dependents = transaction.list()
        .filter(artifact => artifact.dependsOn.includes(id))
        .map((artifact): Artifact => ({
          ...artifact,
          dependsOn: artifact.dependsOn.filter(dependency => dependency !== id),
          updatedAt: this.history.now(),
          history: [
            ...artifact.history,
            this.history.event(actor, 'updated', messageOf('artifact.history.dependencyRemoved', { id }), {
              changes: [{ field: 'depends_on', from: artifact.dependsOn.join(', '), to: artifact.dependsOn.filter(dependency => dependency !== id).join(', ') || 'none' }],
            }),
          ],
        }));
      dependents.forEach(artifact => transaction.save(artifact));
      const features = this.derivation.settleFeature(transaction, current.parentId);
      return {
        ok: true,
        events: [
          { kind: 'deleted', conversationId, id },
          ...[...dependents, ...features].map(artifact => ({ kind: 'saved' as const, conversationId, artifact })),
        ],
      };
    });
    if (!outcome.ok) {
      return outcome;
    }
    this.events.publish(outcome.events ?? []);
    return { ok: true };
  }
}
