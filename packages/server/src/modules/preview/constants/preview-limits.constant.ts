/** How long a setup step, a service's preparation or a build may run. */
export const STEP_TIMEOUT_MS = 600_000;

/** How long a service may take to listen once its process started. */
export const START_TIMEOUT_MS = 60_000;

/** How long showing a preview waits for it to run before it answers that it is still starting. */
export const SHOW_PREVIEW_TIMEOUT_MS = 90_000;

/** The wait of an agent that calls a tool: well under the 60 s an agent CLI waits for a tool to answer. */
export const SHOW_PREVIEW_TOOL_TIMEOUT_MS = 30_000;
