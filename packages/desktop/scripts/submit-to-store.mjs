// Usage: node scripts/submit-to-store.mjs <Store ID> <package.appx> <upload.zip>
// Submits the package, held at the root of the ZIP, to the Microsoft Store for certification, with the access token of
// the submission API in PARTNER_CENTER_ACCESS_TOKEN.
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { readAccessToken, submitToStore } from './lib/store-submission.mjs';


const [applicationId, packagePath, zipPath] = process.argv.slice(2);
await submitToStore({
  applicationId,
  packageFileName: basename(packagePath),
  zipPath,
  accessToken: readAccessToken(process.env),
  deps: {
    fetch,
    readFile: path => readFile(path),
    sleep: ms => sleep(ms),
    now: () => Date.now(),
    log: message => console.log(message),
  },
});
