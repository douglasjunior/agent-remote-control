/**
 * Origin of the dedicated static preview server (`P2P_PREVIEW_ORIGIN`), or `null` when remote preview is disabled or
 * misconfigured.
 */
export function previewOrigin(): string | null {
  const raw = process.env.P2P_PREVIEW_ORIGIN?.trim().replace(/\/+$/, '');
  if (!raw) {
    return null;
  }
  try {
    const url = new URL(raw);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === raw ? url.origin : null;
  } catch {
    return null;
  }
}
