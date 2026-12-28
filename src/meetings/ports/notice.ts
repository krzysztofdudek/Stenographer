export type Notice = {
  /** A notification that cannot be shown fails nothing. */
  show(text: string): Promise<'shown' | 'not-shown'>;
};
