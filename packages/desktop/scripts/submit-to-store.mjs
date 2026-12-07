// Usage: node scripts/submit-to-store.mjs <Store ID> <package.appx> <upload.zip>
// Submits the package, held at the root of the ZIP, to the Microsoft Store for certification. Reads
// PARTNER_CENTER_TENANT_ID, PARTNER_CENTER_CLIENT_ID and PARTNER_CENTER_CLIENT_SECRET from the environment.
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { readCredentials, submitToStore } from './lib/store-submission.mjs';


const [applicationId, packagePath, zipPath] = process.argv.slice(2);
await submitToStore({
  applicationId,
  packageFileName: basename(packagePath),
  zipPath,
  credentials: readCredentials(process.env),
  deps: {
    fetch,
    readFile: path => readFile(path),
    sleep: ms => sleep(ms),
    now: () => Date.now(),
    log: message => console.log(message),
  },
});
