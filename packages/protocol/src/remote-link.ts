import { decodeBase64Url } from './base64url.js';
import { FINGERPRINT_PATTERN } from './fingerprint.js';
import { isLoopbackHostname } from './loopback.js';


/** The path of the hosted web app for one host: `/i/<instance id>`, the base of every route of the app. */
export const REMOTE_INSTANCE_PATH_PREFIX = '/i/';
/**
 * The signaling server the project runs, offered to the user to pick. It is a suggestion only: no setting defaults to it,
 * since a signaling server serves the page that reads the access token and choosing one is choosing whom to trust.
 */
export const SUGGESTED_SIGNALING_URL = 'https://arc-p2p-server.arc.douglasjunior.work';
/** The guide that explains remote access and what trusting a signaling server means. */
export const REMOTE_ACCESS_DOCS_URL = 'https://github.com/douglasjunior/agent-remote-control/blob/main/docs/WEB.md#remote-access';
const INSTANCE_ID_BYTES = 10;

/**
 * The public id of a host: the first 10 bytes of the SHA-256 fingerprint of its certificate, in hex. Registering an
 * instance then takes the certificate's key, and a link cannot pair an instance with another certificate.
 */
export function deriveInstanceId(fingerprint: string): string {
  return Array.from(decodeBase64Url(fingerprint).subarray(0, INSTANCE_ID_BYTES), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Whether the base64url fingerprint is one of the certificate that derives the instance id. */
export function isFingerprintOf(instanceId: string, fingerprint: string): boolean {
  return FINGERPRINT_PATTERN.test(fingerprint) && deriveInstanceId(fingerprint) === instanceId;
}

/**
 * The link a host prints to be reached from anywhere. The certificate fingerprint and the access token travel in the
 * fragment, which the browser never sends to the server that hosts the page.
 */
export function buildRemoteLink(baseUrl: string, instanceId: string, fingerprint: string, token: string): string {
  const fragment = new URLSearchParams({ fp: fingerprint, token });
  return `${baseUrl.replace(/\/+$/, '')}${REMOTE_INSTANCE_PATH_PREFIX}${instanceId}#${fragment.toString()}`;
}

/** The instance id at the start of a path of the hosted web app, or null outside `/i/<instance id>`. */
export function instanceIdFromPath(pathname: string): string | null {
  const match = /^\/i\/([0-9a-f]{20})(?:\/|$)/.exec(pathname);
  return match ? match[1] : null;
}

/**
 * The base URL of a signaling server a host may trust with its remote link, without a trailing slash: an HTTPS URL,
 * or an HTTP one of the host's own machine. Null for anything else, an empty text included.
 */
export function trustedSignalingBaseUrl(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  const trusted = url.protocol === 'https:' || (url.protocol === 'http:' && isLoopbackHostname(url.hostname));
  return trusted ? url.href.replace(/\/+$/, '') : null;
}
