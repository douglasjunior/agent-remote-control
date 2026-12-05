export type AgentAvailability = {
  readonly agentId: string;
  readonly displayName: string;
  readonly installed: boolean;
  /** The CLI found on the `PATH`. */
  readonly path?: string;
  /** What `<cli> --version` prints, when it answers. */
  readonly version?: string;
  /** The vendor's install instructions. */
  readonly instructionsUrl?: string;
};

/** Which agent CLIs the person installed: the app installs none and runs only the ones on the `PATH`. */
export interface IAgentAvailabilityPort {
  /** Every agent this server knows; `refresh` reads the user's `PATH` first. */
  list(options?: { readonly refresh?: boolean }): Promise<AgentAvailability[]>;
}

export const IAgentAvailabilityPort = Symbol('IAgentAvailabilityPort');
