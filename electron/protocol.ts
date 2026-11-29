/**
 * `ma-file://local/<encoded host path>` serves local images (thumbnails, system icons) to the
 * renderer, restricted to an allow-list of directories.
 */
import { net, protocol } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const SCHEME = 'ma-file';

export function toFileUrl(hostPath: string): string {
  return `${SCHEME}://local/${encodeURIComponent(hostPath)}`;
}

/** Must be called before app 'ready'. */
export function registerSchemePrivileges(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  ]);
}

export function isInside(file: string, roots: string[]): boolean {
  const f = path.resolve(file);
  return roots.some((r) => {
    const root = path.resolve(r);
    return f === root || f.startsWith(root + path.sep);
  });
}

export function handleFileProtocol(allowedRoots: () => string[]): void {
  protocol.handle(SCHEME, (req) => {
    const url = new URL(req.url);
    const file = decodeURIComponent(url.pathname.slice(1));
    if (!isInside(file, allowedRoots())) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
}
