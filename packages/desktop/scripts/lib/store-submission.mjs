const API_URL = 'https://manage.devcenter.microsoft.com/v1.0/my/applications';
const API_RESOURCE = 'https://manage.devcenter.microsoft.com';
const CREDENTIAL_VARIABLES = ['PARTNER_CENTER_TENANT_ID', 'PARTNER_CENTER_CLIENT_ID', 'PARTNER_CENTER_CLIENT_SECRET'];
// The fields of the submission resource that Partner Center fills; the update request leaves them out.
const READ_ONLY_FIELDS = ['id', 'status', 'statusDetails', 'fileUploadUrl', 'friendlyName'];
// Put Blob takes up to 5000 MiB in one request from this version of the Blob service on.
const BLOB_SERVICE_VERSION = '2019-12-12';
const ERROR_BODY_LIMIT = 2_000;

/**
 * @typedef {object} PartnerCenterCredentials
 * @property {string} tenantId
 * @property {string} clientId
 * @property {string} clientSecret
 */

/**
 * The credentials of the Microsoft Entra application that Partner Center lets manage the app's submissions.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {PartnerCenterCredentials}
 */
export function readCredentials(env) {
  const missing = CREDENTIAL_VARIABLES.filter(name => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing ${missing.join(', ')}.`);
  }
  return {
    tenantId: env.PARTNER_CENTER_TENANT_ID,
    clientId: env.PARTNER_CENTER_CLIENT_ID,
    clientSecret: env.PARTNER_CENTER_CLIENT_SECRET,
  };
}

/**
 * Submits a package to the Microsoft Store through the submission API: deletes the pending submission of the app, if
 * any, creates a submission (a copy of the last published one), replaces its packages with `packageFileName`, uploads
 * the ZIP that holds that package, commits the submission and waits for the commit to finish. Listings, pricing and every
 * other field stay as the copy has them. The token and the upload URL are never logged.
 *
 * @typedef {object} StoreSubmissionDependencies
 * @property {typeof fetch} fetch
 * @property {(path: string) => Promise<Uint8Array>} readFile
 * @property {(ms: number) => Promise<void>} sleep
 * @property {() => number} now
 * @property {(message: string) => void} log
 *
 * @param {{ applicationId: string, packageFileName: string, zipPath: string, credentials: PartnerCenterCredentials, deps: StoreSubmissionDependencies, pollIntervalMs?: number, timeoutMs?: number }} options
 * @returns {Promise<{ submissionId: string, status: string }>}
 */
export async function submitToStore({ applicationId, packageFileName, zipPath, credentials, deps, pollIntervalMs = 30_000, timeoutMs = 30 * 60_000 }) {
  const token = await requestToken(credentials, deps.fetch);
  /** @param {string} method @param {string} path @param {unknown} [body] */
  const call = (method, path, body) => callApi(deps.fetch, token, method, `${API_URL}/${encodeURIComponent(applicationId)}${path}`, body);

  const application = await call('GET', '');
  const pendingId = application.pendingApplicationSubmission?.id;
  if (pendingId) {
    deps.log(`Deleting the pending submission ${pendingId}`);
    await call('DELETE', `/submissions/${pendingId}`);
  }

  const submission = await call('POST', '/submissions');
  const submissionId = submission.id;
  deps.log(`Created submission ${submissionId}`);

  const update = { ...submission, applicationPackages: replacePackages(submission.applicationPackages ?? [], packageFileName) };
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
 * An access token for the submission API, from the client credentials of the Entra application. It lasts 60 minutes.
 *
 * @param {PartnerCenterCredentials} credentials
 * @param {typeof fetch} fetch
 * @returns {Promise<string>}
 */
async function requestToken({ tenantId, clientId, clientSecret }, fetch) {
  const response = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret, resource: API_RESOURCE }).toString(),
  });
  if (!response.ok) {
    throw new Error(`The access token request failed with ${response.status}: ${await errorBody(response)}`);
  }
  return (await response.json()).access_token;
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
