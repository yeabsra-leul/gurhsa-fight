/** This computer's LAN address while running the dev server, '' in a build. */
declare const __LAN_HOST__: string;

interface ImportMetaEnv {
  /** Where the game server is. Unset: the same origin as the page. */
  readonly VITE_SERVER_URL?: string;
}
