// The words of the command that need no app: the version and the help, from the shipped program.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { run } from '../driver/run.ts';

const repo = fileURLToPath(new URL('../../', import.meta.url));

test('version prints the version of package.json alone; the help names check, up and version', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'stenographer-version-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const said = (word: string) => run(process.execPath, [join(repo, 'src', 'main.ts'), word], { cwd: home, env: { HOME: home, STENOGRAPHER_HOME: home } });
  const [version, help] = await Promise.all([said('version'), said('help')]);
  const { version: written } = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')) as { version: string };
  assert.deepEqual([version.status, version.stdout], [0, `${written}\n`], version.stderr);
  assert.equal(help.status, 2, help.stderr);
  for (const word of ['check', 'up', 'version']) assert.match(help.stdout, new RegExp(`^  ${word} `, 'm'));
});
