import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export type Ran = { status: number; stdout: string; stderr: string };

export const run = (program: string, args: string[], options: { cwd: string; env: NodeJS.ProcessEnv }) =>
  new Promise<Ran>((done) => execFile(program, args, { ...options, encoding: 'utf8' },
    (error, stdout, stderr) => done({ status: error ? Number(error.code) : 0, stdout, stderr })));

/** A program that stays up, once it has said its first line. `answers` gets each later line, and may give one back. */
export const start = (program: string, args: string[], options: { env: NodeJS.ProcessEnv; answers?: (line: string) => string | null }) =>
  new Promise<{ said: string; end(): Promise<void> }>((done, failed) => {
    const child = spawn(program, args, { env: options.env, stdio: [options.answers ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    let errors = '';
    child.stderr!.setEncoding('utf8').on('data', (part) => { errors += part; });
    const ended = new Promise<void>((resolve) => { child.once('exit', () => resolve()); });
    child.once('exit', (code) => failed(new Error(`${program} ended with ${code}: ${errors}`)));
    let first = true;
    createInterface({ input: child.stdout! }).on('line', (line) => {
      if (first) done({ said: line, end: () => { child.kill(); return ended; } });
      else {
        const answer = options.answers?.(line) ?? null;
        if (answer !== null) child.stdin!.write(`${answer}\n`);
      }
      first = false;
    });
  });
