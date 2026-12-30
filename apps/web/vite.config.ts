import { rmSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** This computer's address on the local network, skipping docker and VM bridges. */
function lanHost(): string {
  for (const [name, list] of Object.entries(networkInterfaces())) {
    if (/^(lo|docker|br-|veth|virbr|tun|tap)/.test(name)) continue;
    const found = list?.find((a) => a.family === 'IPv4' && !a.internal);
    if (found) return found.address;
  }
  return '';
}

/** The prototype's own code, for the /art comparison in dev. It must not be in a build. */
function noPrototype(): Plugin {
  return { name: 'no-prototype', apply: 'build', closeBundle: () => rmSync(new URL('dist/proto-harness.html', import.meta.url), { force: true }) };
}

/**
 * Link previews need the page's full address. A build takes it from VITE_PUBLIC_URL; the dev server uses
 * whatever address the page was asked for (the LAN, or the tunnel).
 */
function linkPreview(): Plugin {
  let origin = process.env.VITE_PUBLIC_URL?.replace(/\/$/, '') ?? '';
  return {
    name: 'link-preview',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const host = req.headers.host;
        if (host && /^[\w.:[\]-]+$/.test(host)) origin = `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${host}`;
        next();
      });
    },
    transformIndexHtml: (html) => html.replaceAll('__ORIGIN__', origin),
  };
}

// In dev the game server is reached through this one, so a phone only needs this one port.
const proxy = { '/socket.io': { target: 'http://localhost:3001', ws: true } };

export default defineConfig(({ command }) => ({
  plugins: [react(), linkPreview(), noPrototype()],
  define: {
    __LAN_HOST__: JSON.stringify(command === 'serve' ? lanHost() : ''),
    // /stats and the ping display: always in dev, in a build only with VITE_DEBUG_TOOLS=1
    __TOOLS__: JSON.stringify(command === 'serve' || process.env.VITE_DEBUG_TOOLS === '1'),
  },
  server: { host: true, proxy },
  preview: { host: true, proxy },
}));
