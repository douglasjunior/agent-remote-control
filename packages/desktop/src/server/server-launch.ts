import type { SettingKey } from '@agent-remote-control/protocol/settings';
import { AppToServerMessage } from '@agent-remote-control/protocol/supervisor-message';


/** How to start the server: the script, the Node.js that runs it and the environment variables it reads. */
export type ServerLaunch = {
  entry: string;
  nodePath: string;
  env: Record<string, string>;
};

export type ServerLaunchInputs = {
  entry: string;
  nodePath: string;
  dataDir: string;
  workspaceDir: string;
  port: number;
  /** The built web app the server serves on its own port, for the devices that open it in a browser. */
  webStaticDir: string;
  /** The origins of the renderer, which the server accepts on its WebSocket besides its own. */
  allowedOrigins: readonly string[];
  /** The bundled Node.js, npm and pnpm, which the server pins at the front of its `PATH`. Unset while developing. */
  toolchainDir?: string;
  /** The writable Corepack cache that holds pnpm. Set with the toolchain. */
  corepackHome?: string;
};

/**
 * The settings the app sets and the server keeps out of the page's reach: the window reaches the server through the web
 * channel, on the port the app picked and from the renderer's origins, and the app changes the projects folder itself.
 */
export const APP_MANAGED_SETTINGS = ['WORKSPACE_DIR', 'PORT', 'WEB_ENABLED', 'WEB_ALLOWED_ORIGINS'] as const satisfies readonly SettingKey[];

/** The address the renderer reaches the server on, where the port is picked. */
export const SERVER_LOOPBACK = '127.0.0.1';

export function buildServerLaunch(inputs: ServerLaunchInputs): ServerLaunch {
  const env: Record<string, string> = {
    // An empty file name reads no `.env`: the app configures the server through these variables alone.
    ARC_ENV_FILE: '',
    DATA_DIR: inputs.dataDir,
    WORKSPACE_DIR: inputs.workspaceDir,
    PORT: String(inputs.port),
    WEB_ENABLED: 'true',
    WEB_ALLOWED_ORIGINS: inputs.allowedOrigins.join(','),
    ARC_APP_MANAGED_SETTINGS: APP_MANAGED_SETTINGS.join(','),
    // The default of the app; Settings › Network opens the server to the network.
    HOST: SERVER_LOOPBACK,
    WEB_STATIC_DIR: inputs.webStaticDir,
  };
  if (inputs.toolchainDir) {
    env.ARC_TOOLCHAIN_DIR = inputs.toolchainDir;
  }
  if (inputs.corepackHome) {
    env.COREPACK_HOME = inputs.corepackHome;
    // A pnpm that is not in the cache downloads without asking, since no terminal is there to answer.
    env.COREPACK_ENABLE_DOWNLOAD_PROMPT = '0';
  }
  return { entry: inputs.entry, nodePath: inputs.nodePath, env };
}

export interface IServerProcess {
  readonly pid: number | undefined;
  send(message: AppToServerMessage): void;
  onMessage(listener: (message: unknown) => void): void;
  onOutput(listener: (source: 'stdout' | 'stderr', chunk: string) => void): void;
  onExit(listener: (code: number | null) => void): void;
}

export interface IServerLauncher {
  launch(launch: ServerLaunch): IServerProcess;
}
