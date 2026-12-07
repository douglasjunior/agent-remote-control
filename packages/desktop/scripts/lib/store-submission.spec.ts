import { readCredentials, submitToStore } from './store-submission.mjs';


const APP = '9NQPBTZB29N2';
const API = `https://manage.devcenter.microsoft.com/v1.0/my/applications/${APP}`;
const TOKEN_URL = 'https://login.microsoftonline.com/tenant/oauth2/token';
const UPLOAD_URL = 'https://ingestion.blob.core.windows.net/ingestion/abc?sv=2014-02-14&sig=a+b%3D&sp=rwl';
const credentials = { tenantId: 'tenant', clientId: 'client', clientSecret: 'secret' };

interface Request {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

type Answer = { status: number; body?: unknown; headers?: Record<string, string> };

/** The token endpoint, the submission API and the blob storage of one submission, answering from `routes`. */
function createFakeStore(overrides: Record<string, Answer | Answer[]> = {}) {
  const requests: Request[] = [];
  const routes: Record<string, Answer | Answer[]> = {
    [`POST ${TOKEN_URL}`]: { status: 200, body: { access_token: 'the-token', expires_in: '3599' } },
    [`GET ${API}`]: { status: 200, body: { id: APP, lastPublishedApplicationSubmission: { id: '1' } } },
    [`POST ${API}/submissions`]: {
      status: 201,
      body: {
        id: '2',
        status: 'PendingCommit',
        statusDetails: { errors: [], warnings: [], certificationReports: [] },
        fileUploadUrl: UPLOAD_URL,
        friendlyName: 'Submission 2',
        pricing: { priceId: 'Free', trialPeriod: 'NoFreeTrial' },
        listings: { 'en-us': { baseListing: { title: 'Agent Remote Control' } } },
        applicationPackages: [{ fileName: 'ARC-1.0.0-x64.appx', fileStatus: 'Uploaded', id: '10', version: '1.0.0.0' }],
      },
    },
    [`PUT ${API}/submissions/2`]: { status: 200, body: { id: '2' } },
    [`PUT ${UPLOAD_URL.replace('+', '%2B')}`]: { status: 201 },
    [`POST ${API}/submissions/2/commit`]: { status: 200, body: { status: 'CommitStarted' } },
    [`GET ${API}/submissions/2/status`]: { status: 200, body: { status: 'PreProcessing', statusDetails: { errors: [], warnings: [] } } },
    ...overrides,
  };
  const fetch = async (url: string, init: { method: string; headers: Record<string, string>; body?: string | Uint8Array }) => {
    requests.push({ method: init.method, url, headers: init.headers, body: init.body });
    const route = routes[`${init.method} ${url}`];
    const answer = Array.isArray(route) ? route.shift() : route;
    if (!answer) {
      return new Response('{"code":"NotFound"}', { status: 404 });
    }
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), { status: answer.status, headers: answer.headers });
  };
  return { fetch: fetch as unknown as typeof globalThis.fetch, requests };
}

function create(overrides?: Record<string, Answer | Answer[]>, options: { pollIntervalMs?: number; timeoutMs?: number } = {}) {
  const store = createFakeStore(overrides);
  const logs: string[] = [];
  const sleeps: number[] = [];
  let clock = 0;
  const deps = {
    fetch: store.fetch,
    readFile: async (path: string) => new TextEncoder().encode(`zip at ${path}`),
    sleep: async (ms: number) => {
      sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
    log: (message: string) => logs.push(message),
  };
  const submit = () => submitToStore({ applicationId: APP, packageFileName: 'ARC-1.1.0-x64.appx', zipPath: '/tmp/upload.zip', credentials, deps, ...options });
  return { submit, requests: store.requests, logs, sleeps };
}

function bodyOf(requests: Request[], method: string, url: string) {
  return requests.find(request => request.method === method && request.url === url)?.body;
}

describe('readCredentials', () => {
  it('should read the three Partner Center variables', () => {
    expect(readCredentials({ PARTNER_CENTER_TENANT_ID: 't', PARTNER_CENTER_CLIENT_ID: 'c', PARTNER_CENTER_CLIENT_SECRET: 's' })).toEqual({ tenantId: 't', clientId: 'c', clientSecret: 's' });
  });

  it('should name every missing variable', () => {
    expect(() => readCredentials({ PARTNER_CENTER_CLIENT_ID: 'c', PARTNER_CENTER_CLIENT_SECRET: '' })).toThrow('Missing PARTNER_CENTER_TENANT_ID, PARTNER_CENTER_CLIENT_SECRET.');
  });
});

describe('submitToStore', () => {
  it('should get a token with the client credentials for the submission API', async () => {
    const { submit, requests } = create();

    await submit();

    const body = new URLSearchParams(bodyOf(requests, 'POST', TOKEN_URL) as string);
    expect(Object.fromEntries(body)).toEqual({ grant_type: 'client_credentials', client_id: 'client', client_secret: 'secret', resource: 'https://manage.devcenter.microsoft.com' });
    expect(requests.filter(request => request.url.startsWith(API)).every(request => request.headers.Authorization === 'Bearer the-token')).toBe(true);
  });

  it('should replace the packages of the copied submission and keep everything else', async () => {
    const { submit, requests } = create();

    await submit();

    expect(bodyOf(requests, 'PUT', `${API}/submissions/2`)).toBe(JSON.stringify({
      pricing: { priceId: 'Free', trialPeriod: 'NoFreeTrial' },
      listings: { 'en-us': { baseListing: { title: 'Agent Remote Control' } } },
      applicationPackages: [
        { fileName: 'ARC-1.0.0-x64.appx', fileStatus: 'PendingDelete', id: '10', version: '1.0.0.0' },
        { fileName: 'ARC-1.1.0-x64.appx', fileStatus: 'PendingUpload', minimumDirectXVersion: 'None', minimumSystemRam: 'None' },
      ],
    }));
  });

  it('should add the package to a copied submission that has none', async () => {
    const { submit, requests } = create({ [`POST ${API}/submissions`]: { status: 201, body: { id: '2', fileUploadUrl: UPLOAD_URL } } });

    await submit();

    expect(JSON.parse(bodyOf(requests, 'PUT', `${API}/submissions/2`) as string).applicationPackages).toEqual([{ fileName: 'ARC-1.1.0-x64.appx', fileStatus: 'PendingUpload', minimumDirectXVersion: 'None', minimumSystemRam: 'None' }]);
  });

  it('should update, upload the ZIP as a block blob and commit, in this order', async () => {
    const { submit, requests } = create();

    const result = await submit();

    expect(requests.map(request => `${request.method} ${request.url}`)).toEqual([
      `POST ${TOKEN_URL}`,
      `GET ${API}`,
      `POST ${API}/submissions`,
      `PUT ${API}/submissions/2`,
      `PUT ${UPLOAD_URL.replace('+', '%2B')}`,
      `POST ${API}/submissions/2/commit`,
      `GET ${API}/submissions/2/status`,
    ]);
    const upload = requests[4];
    expect(upload.headers).toEqual({ 'x-ms-blob-type': 'BlockBlob', 'x-ms-version': '2019-12-12', 'Content-Type': 'application/zip' });
    expect(new TextDecoder().decode(upload.body as Uint8Array)).toBe('zip at /tmp/upload.zip');
    expect(result).toEqual({ submissionId: '2', status: 'PreProcessing' });
  });

  it('should delete the pending submission before creating one', async () => {
    const { submit, requests, logs } = create({
      [`GET ${API}`]: { status: 200, body: { id: APP, pendingApplicationSubmission: { id: '7' } } },
      [`DELETE ${API}/submissions/7`]: { status: 204 },
    });

    await submit();

    expect(requests.map(request => `${request.method} ${request.url}`).slice(1, 4)).toEqual([`GET ${API}`, `DELETE ${API}/submissions/7`, `POST ${API}/submissions`]);
    expect(logs).toContain('Deleting the pending submission 7');
  });

  it('should poll while the commit runs and report the status it reaches', async () => {
    const { submit, sleeps, logs } = create({
      [`GET ${API}/submissions/2/status`]: [
        { status: 200, body: { status: 'CommitStarted' } },
        { status: 200, body: { status: 'CommitStarted' } },
        { status: 200, body: { status: 'PreProcessing', statusDetails: { warnings: [{ code: 'SalesUnsupportedWarning', details: 'Sales are ignored.' }] } } },
      ],
    }, { pollIntervalMs: 10 });

    await expect(submit()).resolves.toEqual({ submissionId: '2', status: 'PreProcessing' });
    expect(sleeps).toEqual([10, 10]);
    expect(logs).toContain('Warning SalesUnsupportedWarning: Sales are ignored.');
    expect(logs.at(-1)).toBe('Submission 2: PreProcessing');
  });

  it('should fail with the errors of a failed commit', async () => {
    const { submit } = create({
      [`GET ${API}/submissions/2/status`]: { status: 200, body: { status: 'CommitFailed', statusDetails: { errors: [{ code: 'InvalidParameterValue', details: 'The package version is lower.' }] } } },
    });

    await expect(submit()).rejects.toThrow('Submission 2 ended in CommitFailed.\n  InvalidParameterValue: The package version is lower.');
  });

  it.each(['Canceled', 'PreProcessingFailed'])('should fail on the status %s without details', async (status) => {
    const { submit } = create({ [`GET ${API}/submissions/2/status`]: { status: 200, body: { status } } });

    await expect(submit()).rejects.toThrow(`Submission 2 ended in ${status}.`);
  });

  it('should stop waiting for a commit that does not finish in time', async () => {
    const { submit, sleeps } = create({ [`GET ${API}/submissions/2/status`]: { status: 200, body: { status: 'CommitStarted' } } }, { pollIntervalMs: 60_000, timeoutMs: 120_000 });

    await expect(submit()).rejects.toThrow('Submission 2 was still CommitStarted after 2 minutes. Follow it in Partner Center.');
    expect(sleeps).toEqual([60_000, 60_000]);
  });

  it('should fail with the answer of a refused token request', async () => {
    const { submit, requests } = create({ [`POST ${TOKEN_URL}`]: { status: 401, body: { error: 'invalid_client', error_description: 'AADSTS7000215: Invalid client secret provided.' } } });

    await expect(submit()).rejects.toThrow('The access token request failed with 401: {"error":"invalid_client","error_description":"AADSTS7000215: Invalid client secret provided."}');
    expect(requests).toHaveLength(1);
  });

  it('should fail with the answer of the API and stop there', async () => {
    const { submit, requests } = create({ [`POST ${API}/submissions`]: { status: 409, body: { code: 'InvalidState', message: 'The app uses a feature the API does not support.' } } });

    await expect(submit()).rejects.toThrow(`POST ${API}/submissions failed with 409: {"code":"InvalidState","message":"The app uses a feature the API does not support."}`);
    expect(requests.at(-1)?.url).toBe(`${API}/submissions`);
  });

  it('should shorten a long error body and name an empty one', async () => {
    const long = create({ [`GET ${API}`]: { status: 500, body: 'x'.repeat(3_000) } });
    const empty = create({ [`GET ${API}`]: { status: 503 } });

    await expect(long.submit()).rejects.toThrow(/failed with 500: "x{1999}…$/);
    await expect(empty.submit()).rejects.toThrow(`GET ${API} failed with 503: (empty body)`);
  });

  it('should report a failed upload by its status and error code, never by its URL', async () => {
    const refused = create({ [`PUT ${UPLOAD_URL.replace('+', '%2B')}`]: { status: 403, body: 'signature details', headers: { 'x-ms-error-code': 'AuthenticationFailed' } } });
    const bare = create({ [`PUT ${UPLOAD_URL.replace('+', '%2B')}`]: { status: 500 } });

    const error = await refused.submit().catch((failure: Error) => failure);
    expect((error as Error).message).toBe('The upload of the package failed with 403 (AuthenticationFailed).');
    await expect(bare.submit()).rejects.toThrow('The upload of the package failed with 500 (no error code).');
    expect(refused.requests.at(-1)?.method).toBe('PUT');
  });

  it('should never log the token or the upload URL', async () => {
    const { submit, logs } = create();

    await submit();

    expect(logs).toEqual([
      'Created submission 2',
      'Replaced the packages of submission 2 with ARC-1.1.0-x64.appx',
      'Uploaded ARC-1.1.0-x64.appx',
      'Committed submission 2',
      'Submission 2: PreProcessing',
    ]);
  });
});
