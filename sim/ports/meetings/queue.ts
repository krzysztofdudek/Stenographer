import type { Queue } from '../../../src/meetings/ports/queue.ts';

export function simulatedQueue() {
  const asked: string[] = [];
  const port: Queue = {
    out: (id, minutes) => { asked.push(`out ${id} ${minutes}m`); },
    in: (id) => { asked.push(`in ${id}`); },
  };
  return { ...port, asked };
}
