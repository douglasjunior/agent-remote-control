import type { DataDirectoryService } from '../services/data-directory.service.js';
import type { ServerEnvironmentService } from '../services/server-environment.service.js';
import type { WorkspaceDirectoryService } from '../services/workspace-directory.service.js';


export const dataDirectoryAt = (path: string): DataDirectoryService => ({ resolve: () => path });

export const workspaceDirectoryAt = (path: string): WorkspaceDirectoryService => ({ resolve: () => path });

export const serverEnvironmentOf = (port: number, staticDirectory?: string, webEnabled = true, host = '0.0.0.0'): ServerEnvironmentService => ({
  port: () => port,
  host: () => host,
  loopbackOnly: () => host === '127.0.0.1',
  runsInContainer: () => false,
  windowsSystemDirectory: () => 'C:\\Windows\\System32',
  webEnabled: () => webEnabled,
  staticDirectory: () => staticDirectory,
});
