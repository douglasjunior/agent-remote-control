import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import type { DataDirectoryService } from '../services/data-directory.service.js';
import { ServerEnvironmentService } from '../services/server-environment.service.js';
import { WorkspaceDirectoryService } from '../services/workspace-directory.service.js';


export const dataDirectoryAt = (path: string): DataDirectoryService => ({ resolve: () => path });

export const workspaceDirectoryAt = (path: string): WorkspaceDirectoryService => Object.assign(new WorkspaceDirectoryService(new StubRuntimeSettings()), { resolve: () => path });

export const serverEnvironmentOf = (port: number, staticDirectory?: string, webEnabled = true, host = '0.0.0.0'): ServerEnvironmentService =>
  Object.assign(
    new ServerEnvironmentService(new StubRuntimeSettings({ PORT: port, HOST: host as '0.0.0.0', WEB_ENABLED: webEnabled, WEB_STATIC_DIR: staticDirectory ?? '' })),
    { runsInContainer: () => false, windowsSystemDirectory: () => 'C:\\Windows\\System32' },
  );
