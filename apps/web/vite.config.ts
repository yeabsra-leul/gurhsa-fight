import { networkInterfaces } from 'node:os';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** This computer's address on the local network, skipping docker and VM bridges. */
function lanHost(): string {
  for (const [name, list] of Object.entries(networkInterfaces())) {
    if (/^(lo|docker|br-|veth|virbr|tun|tap)/.test(name)) continue;
    const found = list?.find((a) => a.family === 'IPv4' && !a.internal);
    if (found) return found.address;
  }
  return '';
}

// In dev the game server is reached through this one, so a phone only needs this one port.
const proxy = { '/socket.io': { target: 'http://localhost:3001', ws: true } };

export default defineConfig(({ command }) => ({
  plugins: [react()],
  define: { __LAN_HOST__: JSON.stringify(command === 'serve' ? lanHost() : '') },
  server: { host: true, proxy },
  preview: { host: true, proxy },
}));
