// Usage: node scripts/merge-mac-feeds.mjs <out> <latest-mac.yml>... — writes the feeds of both Mac builds as one.
import { readFile, writeFile } from 'node:fs/promises';

import { mergeMacFeeds } from './lib/mac-feeds.mjs';


const [out, ...inputs] = process.argv.slice(2);
await writeFile(out, mergeMacFeeds(await Promise.all(inputs.map(input => readFile(input, 'utf8')))));
