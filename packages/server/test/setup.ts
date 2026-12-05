// `@peculiar/x509` (through tsyringe) needs the Reflect polyfill as soon as it is imported, which can precede Nest's.
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createTestLogger } from './testing-module.js';


Logger.overrideLogger(createTestLogger());

/**
 * A spec that builds a module reading `DATA_DIR` (the settings file is read as the module is built) never reaches the
 * repository's `data/`: it gets an empty directory of its own, which `useTemporaryDataDir()` replaces per test.
 */
const dataDir = mkdtempSync(join(tmpdir(), 'arc-spec-data-'));
process.env.DATA_DIR = dataDir;
process.once('exit', () => rmSync(dataDir, { recursive: true, force: true }));
