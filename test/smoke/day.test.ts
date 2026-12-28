// A made-up day as a person starts it: on a Mac with the made-up app, hidden.
import assert from 'node:assert';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { run, start } from '../driver/run.ts';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const main = join(repo, 'sim/main.ts');
const PORT = '4797';

test('a made-up day takes moves by words and ends', async (t) => {
  const day = await start(process.execPath, [main, 'demo', 'empty', '--port', PORT], { env: process.env });
  t.after(() => day.end());
  const say = async (...words: string[]) => (await run(process.execPath, [main, ...words], { cwd: repo, env: process.env })).stdout;

  assert.match(await say('do', PORT, 'call', 'begins'), /Recording since 09:00 .*\n\+ recording Work\//);
  assert.match(await say('do', PORT, 'say', 'Bob', 'Can we talk about the date?'), /recorded: Bob "Can we talk about the date\?"/);
  assert.match(await say('do', PORT, 'pass', '1m'), /Recording since 09:00/);
  assert.match(await say('do', PORT, 'call', 'ends'), /the talk ended/);
  assert.match(await say('end', PORT), /its folder is removed/);
});
