import type { Ids } from '../../../src/shared/ports/ids.ts';

export function simulatedIds(seed = 1) {
  let made = 0;
  let state = seed;
  const told: number[] = [];
  const port: Ids = {
    next: () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`,
    below(count) {
      const next = told.shift();
      if (next !== undefined) return next % count;
      state = (state * 48271) % 2147483647;
      return state % count;
    },
  };
  return {
    ...port,
    /** What `below` gives next, in this order. */
    gives(...numbers: number[]) { told.push(...numbers); },
  };
}
