import { spawn } from 'node:child_process';
import type { Queue } from '../../ports/queue.ts';

export function leaseQueue({ program, path }: { program: string | null; path: string }): Queue {
  // Never waited for: a queue that does not answer must not hold a transcription.
  const ask = (...args: string[]) => {
    if (!program) return;
    spawn(program, args, { detached: true, stdio: 'ignore', env: { ...process.env, PATH: path } }).on('error', () => {}).unref();
  };
  return {
    out: (id, minutes) => ask('out', '--for', `${minutes}m`, '--because', 'transcription', '--as', id),
    in: (id) => ask('in', '--as', id),
  };
}
