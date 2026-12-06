import type { SettingKey } from '@agent-remote-control/protocol/settings';


/** What an agent CLI reads from its environment: where it keeps its credentials and the endpoint of its API. */
export const AGENT_CLI_SETTINGS: readonly SettingKey[] = ['AGENT_CLI_CREDENTIAL_STORE', 'CURSOR_API_ENDPOINT'];
