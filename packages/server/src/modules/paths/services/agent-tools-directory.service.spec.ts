import { join, resolve } from 'node:path';

import { dataDirectoryAt } from '../testing/fixed-directories.js';

import { AgentToolsDirectoryService } from './agent-tools-directory.service.js';


describe('AgentToolsDirectoryService', () => {
  afterEach(() => {
    rs.unstubAllEnvs();
  });

  it('should default to agents/ in the data directory', () => {
    rs.stubEnv('AGENT_TOOLS_DIR', ' ');
    const service = new AgentToolsDirectoryService(dataDirectoryAt('/data'));

    expect(service.resolve()).toBe(join('/data', 'agents'));
    expect(service.binDirectory('linux')).toBe(join('/data', 'agents', 'bin'));
    expect(service.binDirectory('win32')).toBe(join('/data', 'agents'));
  });

  it('should read AGENT_TOOLS_DIR', () => {
    rs.stubEnv('AGENT_TOOLS_DIR', '/home/node/.local');

    expect(new AgentToolsDirectoryService(dataDirectoryAt('/data')).resolve()).toBe(resolve('/home/node/.local'));
    expect(new AgentToolsDirectoryService(dataDirectoryAt('/data')).binDirectory()).toBe(join(resolve('/home/node/.local'), 'bin'));
  });
});
