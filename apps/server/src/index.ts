import { createGameServer } from './server';

// PORT: where to listen. WEB_ORIGIN: comma-separated origins allowed to connect (leave unset on a LAN).
// STATIC_DIR: also serve the built web app from this folder (`npm run serve`).
const port = Number(process.env.PORT ?? 3001);
const origins = process.env.WEB_ORIGIN?.split(',').map((o) => o.trim());
const server = await createGameServer({ port, origins, staticDir: process.env.STATIC_DIR });
console.log(`Gursha Fight server on port ${server.port}`);
