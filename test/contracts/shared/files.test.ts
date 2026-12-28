import assert from 'node:assert/strict';
import { readlinkSync, realpathSync, statSync, symlinkSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import { diskFiles } from '../../../src/shared/adapters/files/disk.ts';
import { systemProcesses } from '../../../src/shared/adapters/files/processes.ts';
import type { Clock } from '../../../src/shared/ports/clock.ts';
import type { Files } from '../../../src/shared/ports/files.ts';
import { makePace } from '../../../sim/pace.ts';
import { simulatedClock } from '../../../sim/ports/shared/clock.ts';
import { wrappedFiles } from '../../../sim/ports/shared/files.ts';
import { scratch } from '../../driver/stand-in.ts';

type Make = (lockFile: string, clock: Clock) => Files;
const text = (bytes: Uint8Array | null) => bytes && new TextDecoder().decode(bytes);

// A wait that is over at once: what is promised is how long it waits in all.
function counted() {
  const clock = { ...simulatedClock(), waited: 0 };
  clock.wait = async (milliseconds) => { clock.waited += milliseconds; };
  return clock;
}

function contract(side: string, make: Make) {
  const open = (t: TestContext) => {
    const folder = scratch((cleanup) => t.after(cleanup));
    const clock = counted();
    return { folder, clock, files: make(`${folder}/lock`, clock) };
  };
  test(`${side} files: whole files, folders, moving and removing`, async (t) => {
    const { folder, files } = open(t);
    assert.equal(await files.read(`${folder}/none`), null);
    assert.equal(await files.info(`${folder}/none`), null);
    assert.deepEqual(await files.list(`${folder}/none`), []);
    assert.equal(await files.write(`${folder}/a/b.txt`, 'one'), 'written');
    assert.equal(await files.write(`${folder}/a/b.txt`, 'two'), 'written');
    assert.equal(text(await files.read(`${folder}/a/b.txt`)), 'two');
    assert.deepEqual(await files.list(`${folder}/a`), [{ name: 'b.txt', kind: 'file' }]);
    assert.equal((await files.info(`${folder}/a/b.txt`))?.bytes, 3);
    assert.equal(await files.makeFolder(`${folder}/c`), 'made');
    assert.equal(await files.makeFolder(`${folder}/c`), 'taken');
    assert.equal(await files.move(`${folder}/a`, `${folder}/c`), 'taken');
    assert.equal(await files.move(`${folder}/none`, `${folder}/d`), 'not-there');
    assert.equal(await files.removeEmptyFolder(`${folder}/a`), 'not-empty');
    assert.equal(await files.move(`${folder}/a`, `${folder}/d`), 'moved');
    await files.remove(`${folder}/d/b.txt`);
    await files.remove(`${folder}/d/b.txt`);
    assert.equal(await files.removeEmptyFolder(`${folder}/d`), 'removed');
    assert.equal(await files.removeEmptyFolder(`${folder}/d`), 'not-there');
  });
  test(`${side} files: what stands behind a link`, async (t) => {
    const { folder, files } = open(t);
    const real = realpathSync(folder);
    await files.write(`${real}/kept/a.txt`, 'one');
    symlinkSync('kept/a.txt', `${folder}/link`);
    symlinkSync('kept/none.txt', `${folder}/to-nothing`);
    assert.equal(await files.behind(`${folder}/link`), `${real}/kept/a.txt`);
    assert.equal(await files.behind(`${folder}/to-nothing`), `${real}/kept/none.txt`);
    assert.equal(await files.behind(`${folder}/kept/a.txt`), `${folder}/kept/a.txt`);
    assert.equal(await files.behind(`${folder}/none`), `${folder}/none`);
  });
  test(`${side} files: a person gives up on a held lock after 30 seconds`, async (t) => {
    const { files, clock } = open(t);
    const lock = await files.lock('person');
    assert.ok(lock !== 'busy');
    assert.equal(await files.lock('person'), 'busy');
    assert.equal(clock.waited, 30_000);
    await lock.release();
    assert.ok((await files.lock('person')) !== 'busy');
  });
  test(`${side} files: a lock whose process has gone is void`, async (t) => {
    const { folder, files, clock } = open(t);
    await files.write(`${folder}/lock`, JSON.stringify({ pid: 999_999, started: 'long ago' }));
    assert.ok((await files.lock('person')) !== 'busy');
    assert.ok(clock.waited < 1000);
  });
}

const processes = { own: 1, startOf: async (pid: number) => (pid === 1 ? 'now' : null) };
contract('simulated', (lockFile, clock) => wrappedFiles(diskFiles({ lockFile, clock, processes }), makePace({}, 0)));
contract('real', (lockFile, clock) => diskFiles({ lockFile, clock, processes }));

test('real files: what is written is for the account alone', async (t) => {
  const folder = scratch((cleanup) => t.after(cleanup));
  const files = diskFiles({ lockFile: `${folder}/lock`, clock: counted(), processes: systemProcesses() });
  await files.write(`${folder}/meetings/a/meeting.json`, '{}');
  await files.makeFolder(`${folder}/meetings/b`);
  const modes = await Promise.all(['meetings', 'meetings/a', 'meetings/b', 'meetings/a/meeting.json'].map((path) => statSync(`${folder}/${path}`).mode & 0o777));
  assert.deepEqual(modes, [0o700, 0o700, 0o700, 0o600]);
});

test('real files: the lock names this process by its start', async (t) => {
  const folder = scratch((cleanup) => t.after(cleanup));
  const own = systemProcesses();
  const files = diskFiles({ lockFile: `${folder}/lock`, clock: counted(), processes: own });
  assert.ok((await files.lock('person')) !== 'busy');
  const holder = JSON.parse(readlinkSync(`${folder}/lock`));
  assert.deepEqual(holder, { pid: own.own, started: await own.startOf(own.own) });
  assert.ok(holder.started);
});
