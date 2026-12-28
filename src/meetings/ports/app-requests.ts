export type Ask = { ask: 'record'; area: string } | { ask: 'stop' } | { ask: 'setup' };

export type Asked = 'done' | { refused: string } | 'no-app';

export type AppRequests = {
  /** Whether this server is the app's own. */
  own(): boolean;
  /** An app that does not answer in five seconds refuses; `no-app` when this server is not the app's. */
  ask(what: Ask): Promise<Asked>;
};
