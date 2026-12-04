import type { Artifact, ArtifactType, QuickClaim } from '../models/artifact.model.js';


export type QuickProjectClaimHolder = {
  readonly conversationId: string;
  readonly taskId: string;
  readonly baseHead: string;
};

export type QuickProjectClaimResult =
  | { readonly ok: true; readonly claim: QuickClaim; readonly alreadyHeld: boolean }
  | { readonly ok: false; readonly holder: QuickProjectClaimHolder };


/** The artifacts of one conversation as one transaction sees them; what it saves or removes is kept only if the whole work succeeds. */
export interface ArtifactTransaction {
  find(id: string): Artifact | undefined;
  list(): readonly Artifact[];
  /** The next free id of the type in the conversation, such as `T-12`; ids are never reused. */
  allocateId(type: ArtifactType): string;
  save(artifact: Artifact): void;
  remove(id: string): void;
}

/** Each conversation keeps its own artifacts, so ids repeat across conversations. */
export interface IArtifactStorePort {
  /** The conversations that have artifacts. */
  conversations(): Promise<readonly string[]>;
  list(conversationId: string): Promise<readonly Artifact[]>;
  find(conversationId: string, id: string): Promise<Artifact | undefined>;
  /**
   * Runs `work` on the board as it is on disk, one transaction at a time across processes, so none sees another half
   * done; resolves once its changes are on disk. A transaction that changes nothing writes nothing.
   */
  transaction<T>(conversationId: string, work: (transaction: ArtifactTransaction) => T): Promise<T>;
  /** Returns the current quick-lane claim holder for `projectName`, if any. */
  findQuickProjectClaim(projectName: string): Promise<QuickProjectClaimHolder | undefined>;
  /** Atomically claims `projectName` for `taskId` with `baseHead` if no other task holds a claim on it. */
  claimQuickProject(conversationId: string, taskId: string, projectName: string, baseHead: string): Promise<QuickProjectClaimResult>;
}

export const IArtifactStorePort = Symbol('IArtifactStorePort');
