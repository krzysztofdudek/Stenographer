import { execFile } from 'node:child_process';

// What tells a living holder of the lock from a later process that got its number.
export type Processes = { own: number; startOf(pid: number): Promise<string | null> };

export function systemProcesses(): Processes {
  let mine: Promise<string | null> | null = null;
  const ask = (pid: number) => new Promise<string | null>((resolve, reject) => {
    execFile('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], { env: { LANG: 'C', TZ: 'UTC' } }, (error, stdout) => {
      // ps ends with 1 when no process has the number.
      if (error && error.code !== 1) reject(error);
      else resolve(stdout.trim() || null);
    });
  });
  return { own: process.pid, startOf: (pid) => (pid === process.pid ? (mine ??= ask(pid)) : ask(pid)) };
}
