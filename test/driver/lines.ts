import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

/** A program spoken to by lines of JSON: it answers a request with calls and then one line with the request's `n`. */
export function spokenTo(program: string) {
  const child = spawn(program, [], { stdio: ['pipe', 'pipe', 'pipe'] });
  let bad = '';
  child.stderr.setEncoding('utf8').on('data', (part) => { bad += part; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const gone = new Promise<number | null>((resolve) => { child.once('close', resolve); });
  return {
    pid: child.pid!,
    async ask(request: { n: number }) {
      const calls: Record<string, unknown>[] = [];
      child.stdin.write(`${JSON.stringify(request)}\n`);
      for (;;) {
        const { value, done } = await lines.next();
        if (done) throw new Error(`the program ended: ${bad}`);
        const line = JSON.parse(value) as Record<string, unknown>;
        if ('n' in line) return { calls, answer: line };
        calls.push(line);
      }
    },
    async end() {
      child.stdin.end();
      return gone;
    },
    kill: () => child.kill('SIGKILL'),
  };
}
