import { join } from 'node:path';


/**
 * The user data folder, named after the full product name: on the case-insensitive file systems of macOS and Windows,
 * `ARC` is the folder of the Arc browser. The app run from source keeps its own, so a development build never touches
 * an installed app's data.
 */
export function userDataFolder(appData: string, isPackaged: boolean): string {
  return join(appData, isPackaged ? 'Agent Remote Control' : 'Agent Remote Control Dev');
}

export type AppLayoutInputs = {
  isPackaged: boolean;
  platform: NodeJS.Platform;
  /** The `resources` folder of the installed app. */
  resourcesPath: string;
  /** The folder of the compiled main process: `packages/desktop/dist` in development. */
  moduleDir: string;
  /** The Node.js that runs the server in development: the system's, since there is no bundled one. */
  developmentNode?: string;
};

export type AppLayout = {
  serverEntry: string;
  nodePath: string;
  webDir: string;
  /** The app's bundled resources (the server, the web app and the server's Node.js); unset while developing. */
  resourcesDir?: string;
};

/**
 * Where the server, the web app and the Node.js that runs the server are. The installed app ships all three in its
 * resources. In development they are the builds of the repository's packages, and the system's Node.js runs the server.
 */
export function resolveAppLayout(inputs: AppLayoutInputs): AppLayout {
  if (inputs.isPackaged) {
    return {
      serverEntry: join(inputs.resourcesPath, 'server', 'dist', 'main.js'),
      nodePath: join(inputs.resourcesPath, 'node', 'bin', inputs.platform === 'win32' ? 'node.exe' : 'node'),
      webDir: join(inputs.resourcesPath, 'web'),
      resourcesDir: inputs.resourcesPath,
    };
  }
  const packages = join(inputs.moduleDir, '..', '..');
  return {
    serverEntry: join(packages, 'server', 'dist', 'main.js'),
    nodePath: inputs.developmentNode ?? 'node',
    webDir: join(packages, 'web', 'dist'),
  };
}
