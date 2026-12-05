import { Injectable } from '@nestjs/common';
import { join } from 'node:path';

import { resolveFromRepositoryRoot } from '../../../repository-root.util.js';

import { DataDirectoryService } from './data-directory.service.js';


/** Where the server installs agent CLIs, and the folder of their executables. */
@Injectable()
export class AgentToolsDirectoryService {
  constructor(private readonly dataDirectory: DataDirectoryService) {}

  /** `AGENT_TOOLS_DIR`, or `agents/` in `DATA_DIR`; a relative one starts from the repository root. */
  resolve(): string {
    const configured = process.env.AGENT_TOOLS_DIR?.trim();
    return configured ? resolveFromRepositoryRoot(configured) : join(this.dataDirectory.resolve(), 'agents');
  }

  /** `npm install --global --prefix` puts executables in `bin/`, and straight in the prefix on Windows. */
  binDirectory(platform: NodeJS.Platform = process.platform): string {
    return platform === 'win32' ? this.resolve() : join(this.resolve(), 'bin');
  }
}
