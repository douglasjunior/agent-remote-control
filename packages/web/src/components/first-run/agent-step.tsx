import { AgentInstalls } from '../auth/agent-installs.js';
import { AgentLogins } from '../auth/agent-logins.js';


/** The agents the server found, the install instructions of the missing ones, and the logins: the blocks of Settings › Agents. */
export function AgentStep() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Install at least one agent with its instructions, choose Check again, then sign in to it. You can add the others later in Settings.
      </p>
      <AgentInstalls />
      <AgentLogins />
    </div>
  );
}
