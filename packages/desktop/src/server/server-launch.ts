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
  lanAccess: boolean;
  /** The built web app the server serves on its own port, for the devices that open it in a browser. */
  webStaticDir: string;
  /** The origins of the renderer, which the server accepts on its WebSocket besides its own. */
  allowedOrigins: readonly string[];
  /** The bundled Node.js, npm and pnpm, which the server pins at the front of its `PATH`. Unset while developing. */
  toolchainDir?: string;
  /** The writable Corepack cache that holds pnpm. Set with the toolchain. */
  corepackHome?: string;
};

/** The address the server binds: loopback, or every interface when other devices may connect. */
export function serverHost(lanAccess: boolean): string {
  return lanAccess ? '0.0.0.0' : '127.0.0.1';
}

export function buildServerLaunch(inputs: ServerLaunchInputs): ServerLaunch {
  const env: Record<string, string> = {
    // An empty file name reads no `.env`: the app configures the server through these variables alone.
    ARC_ENV_FILE: '',
    DATA_DIR: inputs.dataDir,
    WORKSPACE_DIR: inputs.workspaceDir,
    PORT: String(inputs.port),
    HOST: serverHost(inputs.lanAccess),
    WEB_STATIC_DIR: inputs.webStaticDir,
    WEB_ALLOWED_ORIGINS: inputs.allowedOrigins.join(','),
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
