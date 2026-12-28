// The shipped app's way to the command, with a made-up one: what it asks, what it is answered, how it ends.
import assert from 'node:assert';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { run } from '../driver/run.ts';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const mac = { skip: process.platform !== 'darwin' && 'the real side of the app is a Mac program' };

// It reads the first answer, then listens no more and asks again: that answer is written to nobody.
const COMMAND = `import { closeSync, readSync, writeFileSync, appendFileSync } from 'node:fs';
import { createServer } from 'node:net';
const heard = new URL('heard', import.meta.url);
appendFileSync(new URL('words', import.meta.url), process.argv.slice(2).join(' ') + '\\n');
if (process.argv[2] !== 'ui') process.exit(7);
console.log('a line for people');
console.log('{"n":1,"ask":"stop"}');
const read = Buffer.alloc(1000);
writeFileSync(heard, read.subarray(0, readSync(0, read)));
closeSync(0);
console.log('{"n":2,"ask":"setup"}');
// Stays, listening to nobody, until it is stopped.
createServer().listen(0, '127.0.0.1');
`;

test('the app speaks with the command it starts, and outlives one that no longer listens', mac, async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'stenographer-commands-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const src = join(base, 'program', 'current', 'src');
  mkdirSync(src, { recursive: true });
  writeFileSync(join(base, 'program', 'node-path'), `${process.execPath}\n`);
  writeFileSync(join(src, 'main.ts'), COMMAND);

  const built = await run('swift', ['build', '--product', 'Stenographer'], { cwd: repo, env: process.env });
  assert.strictEqual(built.status, 0, `${built.stdout}${built.stderr}`);
  const app = await run(join(repo, '.build/debug/Stenographer'), ['--test-commands', '1'], { cwd: repo, env: { ...process.env, STENOGRAPHER_HOME: base } });

  assert.strictEqual(app.status, 0, app.stdout + app.stderr);
  assert.strictEqual(app.stdout, 'asked {"n":1,"ask":"stop"}\nasked {"n":2,"ask":"setup"}\nended 15\nrun 7\n');
  assert.strictEqual(readFileSync(join(src, 'heard'), 'utf8'), '{"heard":{"n":1,"ask":"stop"}}\n');
  assert.strictEqual(readFileSync(join(src, 'words'), 'utf8'), 'ui --port 1 --owned\nafter it\n');
  // What the app's command writes is the account's alone.
  assert.strictEqual(statSync(join(src, 'heard')).mode & 0o777, 0o600);

  // The shipped app records on no word from outside. Without a finished setup an older one refuses these words too.
  const asked = await run(join(repo, '.build/debug/Stenographer'), ['--test-capture', '1', '0', base], { cwd: repo, env: { ...process.env, STENOGRAPHER_HOME: base } });
  assert.deepStrictEqual([asked.status, asked.stdout], [2, 'unknown words: --test-capture 1 0 ' + base + '\n']);
});
