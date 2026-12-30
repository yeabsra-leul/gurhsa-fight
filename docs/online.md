# Online play (Part B)

This is the current spec. It replaces any earlier Part B text.
Two stages. **Stop after each one**; B2 starts only after B1 is approved.

## B1: rooms and a working match
- `apps/server`: Node + Socket.IO, WebSocket transport only. It runs `packages/core` at 60 ticks/s and is
  the only judge. Clients send numbered inputs, never positions or results. Validate and rate-limit every message.
- Host picks a variant and gets `/r/CODE`: 6 characters, none easily confused. Share uses `navigator.share`
  when available, plus Copy link via `copyText` (`apps/web/src/shared/copy.ts`).
- Friend opens the link, sees who invited them to what, taps Join, countdown starts. No accounts.
  Host is Selam, guest is Dawit, own character "(you)".
- Host can play the computer while waiting, and is told when the friend joins.
- About 30 snapshots/s plus events, drawn simply for now.
- Handle: room full, expired link, friend left, rematch, server unreachable. Delete empty rooms.
  Solo must work with no server.
- Disconnect: pause, 10 s to rejoin with a session token, then the other player wins.
  A phone switching apps counts as a disconnect.
- Tests with two real socket clients: full match, rejoin, third visitor, malformed input, rematch.
- It must work between the computer and the phone on the LAN.

Commit and STOP. The user tests it.

## B2: make it feel good with delay (only after B1 is approved)
- Predict only your own movement and charge, then correct smoothly. Hits, belly and wins always come from the server.
- Interpolate the opponent's movement briefly. After a throw their path is fixed, so draw that arm at
  estimated server time, not in the past.
- Dev-only delay and jitter controls. Test at 0, 80, 150 and 250 ms, and report how much time is left to
  dodge a small gursha at each.
- Telegram link preview: image, title, description.
- `/stats` also records online matches, with average delay.

Commit and STOP, then give deploy steps for web and server.

## Budget
If a tuning or flaky-test problem takes more than 3 attempts, stop and report what was found.

## Running it (B1)
`npm run dev` at the repo root starts the game server (port 3001) and the web dev server (port 5173).
The page reaches the game server through the web dev server, so a phone on the LAN needs only
`http://<computer's address>:5173`. In production, set `VITE_SERVER_URL` for the web build and
`PORT` / `WEB_ORIGIN` for the server.

Layout: `apps/server` (rooms in `room.ts`, sockets and clock in `server.ts`), `packages/protocol`
(messages), `apps/web/src/online` (client).

## Choices made where the spec was silent
- Before the match starts, a hidden page stays connected but "away", and a host who drops out is waited
  for (5 minutes): that is them sending the link. The countdown starts when both are looking.
- In a match, a hidden page disconnects (on a computer too, e.g. switching tabs).
- Leaving on purpose (Home / Leave) closes the room at once; the 10 s only covers disconnects.
- The finished-match screen stays up after the room closes; only Rematch is gone.

## Changes approved with B1
- After a rejoin, a 3-second countdown before play resumes.
- Each player has 20 s of disconnected time per match, at most 10 s at once; then they forfeit.
- Leave asks for confirmation during a match.
- When the friend joins while the host's page is hidden, the tab title changes. The friend sees
  "Waiting for your friend to come back".
- B2 also gets an npm script for a temporary HTTPS tunnel (cloudflared), page and WebSocket on one origin.

## B2 as built
- Own movement and charge: `apps/web/src/online/predict.ts` replays unacknowledged inputs with core's
  `predictPlayer`. Arms and the opponent: `online/netview.ts`.
- "Delay" in the dev controls and in `npm run dodge -w @gursha/server` is added round-trip time.
- Time left to start dodging a small gursha (size 0.16, 583 ms flight), from the moment the arm appears:
  0 ms: 455 ms, 80 ms: 378 ms, 150 ms: 313 ms, 250 ms: 230 ms. The server does no lag compensation.
- Tunnel: `npm run dev`, then in a second terminal `npm run tunnel`; open the printed https address on
  every device.

## Deploying (not done yet)
1. **Server** (a host that keeps one Node 22+ process running and allows WebSockets, e.g. Railway, Render, Fly.io):
   install at the repo root with `npm ci`, start with `npm start -w @gursha/server`.
   Set `PORT` if the host does not, and `WEB_ORIGIN=https://<web address>`. Health check: `/health`.
   Run exactly one instance: rooms live in its memory, and a restart or redeploy ends every match.
2. **Web** (any static host): build with
   `VITE_SERVER_URL=https://<server address> VITE_PUBLIC_URL=https://<web address> npm run build -w @gursha/web`,
   publish `apps/web/dist`, and serve `index.html` for every unknown path (`/r/CODE` needs it).
3. Check: open the web address on two devices, play a match, and send a room link in Telegram to see the preview.
   Telegram caches previews; `@WebpageBot` refreshes one.

Known limit: behind the host's proxy every player has the same address, so the limit of 30 new rooms a minute
applies to everyone together.
