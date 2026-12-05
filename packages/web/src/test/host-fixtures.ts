import { encodeBase64Url } from '@agent-remote-control/protocol/base64url';
import { deriveInstanceId } from '@agent-remote-control/protocol/remote-link';


/** A host the browser opened before: what its link left in `localStorage`, for a fingerprint made from `seed`. */
export function rememberHost(seed: number, options: { readonly name?: string; readonly token?: string | null } = {}) {
  const fingerprint = encodeBase64Url(Uint8Array.from({ length: 32 }, (_, index) => (seed + index) % 256));
  const instanceId = deriveInstanceId(fingerprint);
  localStorage.setItem(`arc.remote.${instanceId}.fingerprint`, fingerprint);
  if (options.token !== null) {
    localStorage.setItem(`arc.accessToken.${instanceId}`, options.token ?? 'token');
  }
  if (options.name) {
    localStorage.setItem(`arc.remote.${instanceId}.name`, options.name);
  }
  return { instanceId, fingerprint };
}
