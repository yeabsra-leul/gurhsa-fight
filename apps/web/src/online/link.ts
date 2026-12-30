/** The link to send. A host on localhost would send a link only they can open, so dev swaps in the LAN address. */
export function roomLink(code: string, loc: Pick<Location, 'protocol' | 'hostname' | 'port'> = location, lanHost: string = __LAN_HOST__): string {
  const local = loc.hostname === 'localhost' || loc.hostname === '127.0.0.1' || loc.hostname === '[::1]';
  const host = local && lanHost ? lanHost : loc.hostname;
  return `${loc.protocol}//${host}${loc.port ? `:${loc.port}` : ''}/r/${code}`;
}
