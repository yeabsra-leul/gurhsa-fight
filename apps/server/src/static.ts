// Serves a built web app. Only the files that were in the build folder at startup can be fetched: the request
// path is looked up in that list, never joined onto the disk, so nothing else is reachable.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, relative, sep } from 'node:path';

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  png: 'image/png',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  json: 'application/json',
  woff2: 'font/woff2',
};
/** What may be served at all. No source maps, no anything else that ends up in the folder. */
const typeOf = (path: string): string | undefined => TYPES[path.slice(path.lastIndexOf('.') + 1)];

export function staticFiles(dir: string): (req: IncomingMessage, res: ServerResponse) => void {
  const files = new Map<string, Buffer>();
  for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const path = join(dir, name);
    if (statSync(path).isFile() && typeOf(path)) files.set('/' + relative(dir, path).split(sep).join('/'), readFileSync(path));
  }
  const page = files.get('/index.html')?.toString('utf8');
  if (!page) throw new Error(`no index.html in ${dir}: build the web app first`);

  return (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
    const path = (req.url ?? '/').split('?')[0]!;
    const send = (type: string, body: Buffer | string, cache: string) => {
      res.writeHead(200, { 'content-type': type, 'content-length': Buffer.byteLength(body), 'cache-control': cache, 'x-content-type-options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const file = path === '/index.html' ? undefined : files.get(path);
    // build assets carry a hash in their name
    if (file) return send(typeOf(path)!, file, path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    // a missing file is missing; any other path is a page of the app (/, /r/CODE, /stats)
    if (path !== '/index.html' && /\.[^/]*$/.test(path)) return void res.writeHead(404).end();
    // link previews need full addresses: fill in the one this request came to
    const host = req.headers.host ?? '';
    const origin = /^[\w.:[\]-]+$/.test(host) ? `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${host}` : '';
    send(TYPES.html!, page.replaceAll('__ORIGIN__', origin), 'no-cache');
  };
}
