// The made-up app, built and started once, follows every example of the agreement. It needs a Mac.
import assert from 'node:assert';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { spokenTo } from '../driver/lines.ts';
import { run } from '../driver/run.ts';

const repo = fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '');
type Case = { name: string; send: { n: number; do: string }; calls?: object[]; answer: object };
const { cases } = JSON.parse(readFileSync(join(repo, 'test/messages/trial.json'), 'utf8')) as { cases: Case[] };

// A page with the controls the examples name.
const PAGE = `<!doctype html><meta charset="utf-8"><h1>Meetings</h1>
<button>Meetings</button><button>People</button><button>Ears</button><button>Planning</button>
<button>Open the transcript</button><button>Show the folder</button>
<input title="Folder of Work" value="~/notes"><span aria-pressed="true">Polish</span><button onclick="document.querySelector('p').innerHTML = '<input>'; document.querySelector('input').focus()">Delete…</button><p></p>`;

/** `<…>` in an example stands for any text. */
function same(expected: unknown, seen: unknown, where: string) {
  if (typeof expected === 'string' && /^<.*>$/.test(expected)) return assert.strictEqual(typeof seen, 'string', where);
  if (!expected || typeof expected !== 'object') return assert.strictEqual(seen, expected, where);
  assert.ok(seen && typeof seen === 'object', `${where}: ${JSON.stringify(seen)}`);
  assert.deepStrictEqual(Object.keys(seen).sort(), Object.keys(expected).sort(), `${where}: ${JSON.stringify(seen)}`);
  for (const [key, value] of Object.entries(expected)) same(value, (seen as Record<string, unknown>)[key], `${where}.${key}`);
}

const mac = { skip: process.platform !== 'darwin' && 'the made-up app is a Mac program' };

test('the made-up app follows the agreement, and nothing of it shows', mac, async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'stenographer-trial-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const here = (text: string) => text.replaceAll('/tmp/world', base).replaceAll('/tmp/repo', repo);
  mkdirSync(join(base, 'config'));
  writeFileSync(join(base, 'config/config.json'), '{"port": 4780}');
  const server = createServer((_, answer) => answer.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE));
  await new Promise<void>((resolve, reject) => { server.once('error', reject).listen(4780, '127.0.0.1', resolve); });
  t.after(() => { server.closeAllConnections(); server.close(); });

  const built = await run('swift', ['build', '--product', 'oma.stenographer.trial'], { cwd: repo, env: process.env });
  assert.strictEqual(built.status, 0, `${built.stdout}${built.stderr}`);
  const app = spokenTo(join(repo, '.build/debug/oma.stenographer.trial'));
  t.after(() => app.kill());

  for (const one of cases) {
    if (one.send.do === 'ended') {
      // The world writes what the command would.
      const file = join(base, 'data/meetings/Work/2031.03.10 09.00 - Meeting/meeting.json');
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), status: 'done' }));
    }
    if (one.name.startsWith('config.json is gone')) rmSync(join(base, 'config/config.json'));
    const { calls, answer } = await app.ask(JSON.parse(here(JSON.stringify(one.send))));
    same(JSON.parse(here(JSON.stringify(one.calls ?? []))), calls, `${one.send.n} ${one.name}: calls`);
    same(JSON.parse(here(JSON.stringify(one.answer))), answer, `${one.send.n} ${one.name}: answer`);
    const { page } = answer as { page?: { text: string } };
    if (page) assert.match(page.text, /Folder of Work: ~\/notes\nPolish: on/, 'what a field holds and a switch says is read');
    if (one.name === 'the page server asks to record: its answer is what the app writes back') {
      const status = JSON.parse(readFileSync(join(base, 'data/status.json'), 'utf8'));
      assert.deepStrictEqual([status.since, status.byHand], ['2031-03-10T09:01:00.000Z', true]);
    }
    if (one.name === 'the end is written at the next moment') {
      const meeting = join(base, 'data/meetings/Work/2031.03.10 09.01 - Meeting (2)/meeting.json');
      assert.strictEqual(JSON.parse(readFileSync(meeting, 'utf8')).status, 'recorded');
    }
    if (one.name.startsWith('no new file is made')) {
      assert.strictEqual(existsSync(join(base, 'config/config.json')), false);
      assert.strictEqual(JSON.parse(readFileSync(join(base, 'data/status.json'), 'utf8')).lastError, 'config.json cannot be read');
    }
    if (one.send.do === 'start') {
      // Neither in the Dock nor able to be the active app.
      const found = await run('lsappinfo', ['find', `pid=${app.pid}`], { cwd: repo, env: process.env });
      const seen = found.stdout.trim() ? await run('lsappinfo', ['info', '-only', 'ApplicationType', found.stdout.trim()], { cwd: repo, env: process.env }) : found;
      assert.doesNotMatch(seen.stdout, /Foreground|UIElement/, 'the made-up app is an app somebody sees');
    }
  }
  assert.strictEqual(await app.end(), 0);
});
