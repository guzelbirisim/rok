/** The server's build and deploy state, as clients see it. */
export interface ServerInfo {
  /** Build version (ROK_VERSION; `dev` locally). A client that sees a different one reloads. */
  version: string;
  /** Set while an update is planned: running games go on, new ones can't start until `until` at the latest. */
  draining: { until: string } | null;
}

/**
 * What `server.watch` sends: `server.hello` first on every (re)connect, `server.drain` when the
 * drain starts, ends or changes, and `server.updating` right before the server restarts.
 */
export type ServerEvent =
  | { type: 'server.hello'; server: ServerInfo }
  | { type: 'server.drain'; draining: ServerInfo['draining'] }
  | { type: 'server.updating' };
