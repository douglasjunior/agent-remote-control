const API_URL = 'https://manage.devcenter.microsoft.com/v1.0/my/applications';
const ACCESS_TOKEN_VARIABLE = 'PARTNER_CENTER_ACCESS_TOKEN';
// The fields of the submission resource that Partner Center fills; the update request leaves them out.
const READ_ONLY_FIELDS = ['id', 'status', 'statusDetails', 'fileUploadUrl', 'friendlyName'];
// Put Blob takes up to 5000 MiB in one request from this version of the Blob service on.
const BLOB_SERVICE_VERSION = '2019-12-12';
const ERROR_BODY_LIMIT = 2_000;
// How the API refuses a submission that Partner Center created or edited.
const MADE_IN_PARTNER_CENTER = /submissions that are created through the API/;

/**
 * The access token of the submission API. It must outlive the upload and the 30 minutes the commit may take.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {string}
 */
export function readAccessToken(env) {
  const token = env[ACCESS_TOKEN_VARIABLE];
  if (!token) {
    throw new Error(`Missing ${ACCESS_TOKEN_VARIABLE}.`);
  }
  return token;
}

/**
 * Submits a package to the Microsoft Store through the submission API: deletes the pending submission of the app, if
 * any, creates a submission (a copy of the last published one), replaces its packages with `packageFileName`, uploads
 * the ZIP that holds that package, commits the submission and waits for the commit to finish. The submission is
 * published as soon as it passes certification (`targetPublishMode: Immediate`), whatever the copy says, so a release
 * reaches the Store without anyone opening Partner Center. Listings, pricing and every other field stay as the copy has
 * them. The token and the upload URL are never logged.
 *
 * @typedef {object} StoreSubmissionDependencies
 * @property {typeof fetch} fetch
 * @property {(path: string) => Promise<Uint8Array>} readFile
 * @property {(ms: number) => Promise<void>} sleep
 * @property {() => number} now
 * @property {(message: string) => void} log
 *
 * @param {{ applicationId: string, packageFileName: string, zipPath: string, accessToken: string, deps: StoreSubmissionDependencies, pollIntervalMs?: number, timeoutMs?: number }} options
 * @returns {Promise<{ submissionId: string, status: string }>}
 */
export async function submitToStore({ applicationId, packageFileName, zipPath, accessToken, deps, pollIntervalMs = 30_000, timeoutMs = 30 * 60_000 }) {
  /** @param {string} method @param {string} path @param {unknown} [body] */
  const call = (method, path, body) => callApi(deps.fetch, accessToken, method, `${API_URL}/${encodeURIComponent(applicationId)}${path}`, body);

  const application = await call('GET', '');
  const pendingId = application.pendingApplicationSubmission?.id;
  if (pendingId) {
    deps.log(`Deleting the pending submission ${pendingId}`);
    await call('DELETE', `/submissions/${pendingId}`).catch((error) => {
      if (!MADE_IN_PARTNER_CENTER.test(error.message)) {
        throw error;
      }
      throw new Error(
        `The pending submission ${pendingId} cannot be deleted through the API, which deletes only the submissions it created `
        + `(one created or edited in Partner Center is not): delete it in Partner Center, then run this job again.\n${error.message}`,
      );
    });
  }

  const submission = await call('POST', '/submissions');
  const submissionId = submission.id;
  deps.log(`Created submission ${submissionId}`);

  const update = {
    ...submission,
    targetPublishMode: 'Immediate',
    applicationPackages: replacePackages(submission.applicationPackages ?? [], packageFileName),
  };
  for (const field of READ_ONLY_FIELDS) {
    delete update[field];
  }
  await call('PUT', `/submissions/${submissionId}`, update);
  deps.log(`Replaced the packages of submission ${submissionId} with ${packageFileName}`);

  await uploadZip(deps.fetch, submission.fileUploadUrl, await deps.readFile(zipPath));
  deps.log(`Uploaded ${packageFileName}`);

  await call('POST', `/submissions/${submissionId}/commit`);
  deps.log(`Committed submission ${submissionId}`);

  const status = await waitForCommit({ call, submissionId, deps, pollIntervalMs, timeoutMs });
  deps.log(`Submission ${submissionId}: ${status}`);
  return { submissionId, status };
}

/**
 * The packages of the copied submission marked for deletion, followed by the new one.
 *
 * @param {readonly { fileName: string, fileStatus: string }[]} packages
 * @param {string} fileName
 */
function replacePackages(packages, fileName) {
  return [
    ...packages.map(existing => ({ ...existing, fileStatus: 'PendingDelete' })),
    { fileName, fileStatus: 'PendingUpload', minimumDirectXVersion: 'None', minimumSystemRam: 'None' },
  ];
}

/**
 * Polls the status of a committed submission while it is `CommitStarted`. A status that ends in `Failed`, or
 * `Canceled`, fails with the errors Partner Center reports.
 *
 * @param {{ call: (method: string, path: string) => Promise<any>, submissionId: string, deps: StoreSubmissionDependencies, pollIntervalMs: number, timeoutMs: number }} options
 */
async function waitForCommit({ call, submissionId, deps, pollIntervalMs, timeoutMs }) {
  const deadline = deps.now() + timeoutMs;
  let current = await call('GET', `/submissions/${submissionId}/status`);
  while (current.status === 'CommitStarted') {
    if (deps.now() >= deadline) {
      throw new Error(`Submission ${submissionId} was still CommitStarted after ${timeoutMs / 60_000} minutes. Follow it in Partner Center.`);
    }
    await deps.sleep(pollIntervalMs);
    current = await call('GET', `/submissions/${submissionId}/status`);
  }
  for (const warning of current.statusDetails?.warnings ?? []) {
    deps.log(`Warning ${warning.code}: ${warning.details}`);
  }
  if (current.status === 'Canceled' || current.status.endsWith('Failed')) {
    const errors = (current.statusDetails?.errors ?? []).map(error => `\n  ${error.code}: ${error.details}`).join('');
    throw new Error(`Submission ${submissionId} ended in ${current.status}.${errors}`);
  }
  return current.status;
}

/**
 * @param {typeof fetch} fetch
 * @param {string} token
 * @param {string} method
 * @param {string} url
 * @param {unknown} [body]
 */
async function callApi(fetch, token, method, url, body) {
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${method} ${url} failed with ${response.status}: ${await errorBody(response)}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : undefined;
}

/**
 * Uploads the ZIP to the Azure Blob Storage SAS URL of the submission. Its error is told by the status and the error
 * code header, never the URL or the response body, which carry the signature.
 *
 * @param {typeof fetch} fetch
 * @param {string} fileUploadUrl
 * @param {Uint8Array} zip
 */
async function uploadZip(fetch, fileUploadUrl, zip) {
  // Blob storage reads a `+` in the query as a space, which breaks the signature, so a literal one goes encoded.
  const response = await fetch(fileUploadUrl.replace(/\+/g, '%2B'), {
    method: 'PUT',
    headers: { 'x-ms-blob-type': 'BlockBlob', 'x-ms-version': BLOB_SERVICE_VERSION, 'Content-Type': 'application/zip' },
    body: zip,
  });
  if (!response.ok) {
    throw new Error(`The upload of the package failed with ${response.status} (${response.headers.get('x-ms-error-code') ?? 'no error code'}).`);
  }
}

/** @param {Response} response */
async function errorBody(response) {
  const text = await response.text();
  return text.length > ERROR_BODY_LIMIT ? `${text.slice(0, ERROR_BODY_LIMIT)}…` : text || '(empty body)';
}
