import { extname, resolve, sep } from 'node:path';


export const RENDERER_SCHEME = 'app';

const RENDERER_HOST = 'arc';
const INDEX = 'index.html';

export type RendererFile = { readonly kind: 'file'; readonly path: string } | { readonly kind: 'not-found' };

/**
 * The file a request to `app://arc/...` is answered with. The renderer is a single-page app, so an address without a
 * file extension that is no file opens `index.html` and the router takes over; a missing asset is not found. Nothing
 * outside `root` is ever answered: a path that climbs out of it, however it is encoded, is not found.
 */
export function resolveRendererFile(url: string, root: string, isFile: (path: string) => boolean): RendererFile {
  const notFound: RendererFile = { kind: 'not-found' };
  if (!URL.canParse(url)) {
    return notFound;
  }
  const { protocol, host, pathname } = new URL(url);
  if (protocol !== `${RENDERER_SCHEME}:` || host !== RENDERER_HOST) {
    return notFound;
  }
  let requested: string;
  try {
    requested = decodeURIComponent(pathname);
  } catch {
    return notFound;
  }
  const relative = requested.replace(/^\/+/, '');
  const path = resolve(root, relative);
  // On Windows a path such as `C:/x` is absolute: resolving it leaves the folder.
  const inside = path === root || path.startsWith(root + sep);
  if (requested.includes('\0') || requested.includes('\\') || requested.split('/').includes('..') || !inside) {
    return notFound;
  }
  if (relative !== '' && isFile(path)) {
    return { kind: 'file', path };
  }
  return extname(relative) === '' ? { kind: 'file', path: resolve(root, INDEX) } : notFound;
}
