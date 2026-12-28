import { randomInt, randomUUID } from 'node:crypto';
import type { Ids } from '../../ports/ids.ts';

export function systemIds(): Ids {
  return { next: () => randomUUID(), below: (count) => randomInt(count) };
}
