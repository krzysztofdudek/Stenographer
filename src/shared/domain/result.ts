export type Refusal = { refused: string; kind: 'refused' | 'not-found' | 'waits' | 'port-taken' };

export const refuse = (why: string, kind: Refusal['kind'] = 'refused'): Refusal => ({ refused: why, kind });

export const isRefusal = (value: unknown): value is Refusal => typeof value === 'object' && value !== null && 'refused' in value;
