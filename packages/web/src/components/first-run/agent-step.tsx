import { AgentAvailability } from '../auth/agent-availability.js';


/** The same agent rows as Settings › Agents: install state, instructions and sign-in. */
export function AgentStep() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Install at least one agent with its instructions, choose Check again, then sign in to it. You can add the others later in Settings.
      </p>
      <AgentAvailability />
    </div>
  );
}
