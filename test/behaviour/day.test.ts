import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { openDay, type Description } from '../../sim/day.ts';
import { empty } from '../../sim/worlds/empty.ts';
import { fresh } from '../../sim/worlds/new.ts';

async function day(t: TestContext, description: Description = empty) {
  const made = await openDay(description);
  t.after(() => made.move('end'));
  return made;
}

test('a call is recorded, transcribed and listed', async (t) => {
  const made = await day(t);
  await made.move('call', 'begins');
  await made.move('title', 'Meeting compact view | Sync');
  await made.move('say', 'Bob', 'Can we talk about the date?');
  await made.move('pass', '30s');
  await made.move('call', 'ends');
  await made.move('pass', '19s');
  assert.ok(made.recorder.recording, 'quiet for less than 20 seconds');
  await made.move('pass', '1s');
  assert.equal(made.recorder.recording, null);
  assert.match(String(await made.move('look', 'files')), /^done Work\/2031\.03\.10 09\.00 - Sync\ncopy ~\/notes\/2031\.03\.10 09\.00 - Sync$/);
  assert.match(String(await made.move('look', 'notices')), /Ready: Sync/);
});

test('a call under 30 seconds is dropped', async (t) => {
  const made = await day(t);
  await made.move('call', 'begins');
  await made.move('pass', '29s');
  await made.move('call', 'ends');
  await made.move('pass', '20s');
  assert.equal(await made.move('look', 'files'), '');
});

test('not set up and a refused microphone record nothing, until both are mended', async (t) => {
  const made = await day(t, fresh);
  await made.move('call', 'begins');
  await made.move('say', 'Bob', 'Nobody records this.');
  assert.equal(await made.move('look', 'files'), '');
  await made.move('refuse', 'microphone');
  await made.move('choose', 'Finish setting up…');
  await made.move('pass', '1m');
  assert.equal(made.recorder.recording, null);
  await made.move('allow', 'microphone');
  await made.move('pass', '1s');
  assert.ok(made.recorder.recording);
});
