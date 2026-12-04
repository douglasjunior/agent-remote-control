import { ARTIFACT_ID_PREFIXES } from '../constants/artifact-catalog.constant.js';
import type { Artifact } from '../models/artifact.model.js';
import type { ArtifactTransaction, IArtifactStorePort, DirectProjectClaimHolder, DirectProjectClaimResult } from '../ports/artifact-store.port.js';


type Board = { readonly artifacts: Map<string, Artifact>; readonly counters: Record<string, number> };

export class InMemoryArtifactStoreFake implements IArtifactStorePort {
  readonly boards = new Map<string, Board>();
  transactions = 0;

  /** `initial` fills the board of `conversationId`. */
  constructor(initial: readonly Artifact[] = [], conversationId = 'c1') {
    if (initial.length > 0) {
      this.board(conversationId);
      initial.forEach(artifact => this.board(conversationId).artifacts.set(artifact.id, artifact));
    }
  }

  /** The artifacts of a conversation, read straight from the fake. */
  artifactsOf(conversationId = 'c1'): Map<string, Artifact> {
    return this.board(conversationId).artifacts;
  }

  async conversations(): Promise<readonly string[]> {
    return [...this.boards.keys()];
  }

  async list(conversationId: string): Promise<readonly Artifact[]> {
    return [...this.board(conversationId).artifacts.values()];
  }

  async find(conversationId: string, id: string): Promise<Artifact | undefined> {
    return this.board(conversationId).artifacts.get(id);
  }

  async transaction<T>(conversationId: string, work: (transaction: ArtifactTransaction) => T): Promise<T> {
    this.transactions++;
    const board = this.board(conversationId);
    const staged = new Map(board.artifacts);
    const counters = { ...board.counters };
    const result = work({
      find: id => staged.get(id),
      list: () => [...staged.values()],
      allocateId: (type) => {
        const prefix = ARTIFACT_ID_PREFIXES[type];
        do {
          counters[prefix] = (counters[prefix] ?? 0) + 1;
        } while (staged.has(`${prefix}-${counters[prefix]}`));
        return `${prefix}-${counters[prefix]}`;
      },
      save: (artifact) => {
        staged.set(artifact.id, artifact);
      },
      remove: (id) => {
        staged.delete(id);
      },
    });
    board.artifacts.clear();
    staged.forEach((artifact, id) => board.artifacts.set(id, artifact));
    Object.assign(board.counters, counters);
    return result;
  }

  async findDirectProjectClaim(projectName: string): Promise<DirectProjectClaimHolder | undefined> {
    for (const [ownerConversation, board] of this.boards) {
      for (const artifact of board.artifacts.values()) {
        if (artifact.projectName === projectName && artifact.directClaim !== null) {
          return { conversationId: ownerConversation, taskId: artifact.id, baseHead: artifact.directClaim.baseHead };
        }
      }
    }
    return undefined;
  }

  async claimDirectProject(
    conversationId: string,
    taskId: string,
    projectName: string,
    baseHead: string,
  ): Promise<DirectProjectClaimResult> {
    const existing = await this.findDirectProjectClaim(projectName);
    if (existing) {
      if (existing.conversationId === conversationId && existing.taskId === taskId) {
        return { ok: true, claim: { baseHead: existing.baseHead }, alreadyHeld: true };
      }
      return { ok: false, holder: existing };
    }
    const targetBoard = this.board(conversationId);
    const target = targetBoard.artifacts.get(taskId);
    if (target) {
      targetBoard.artifacts.set(taskId, { ...target, directClaim: { baseHead } });
    }
    return { ok: true, claim: { baseHead }, alreadyHeld: false };
  }

  private board(conversationId: string): Board {
    let board = this.boards.get(conversationId);
    if (!board) {
      board = { artifacts: new Map(), counters: {} };
      this.boards.set(conversationId, board);
    }
    return board;
  }
}
