import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { openWorld, said } from '../../sim/world.ts';

/** One meeting done with Bob named in it, and a second one whose transcription stands in the models. */
async function held(t: TestContext) {
  const made = await openWorld({ config: { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }, { name: 'Other' }] } });
  t.after(made.close);
  const first = await made.meeting({ started: '2031-03-09T09:00:00.000Z', tracks: { app: [said('Bob', 1)] } });
  await made.app.meetings.nameSpeaker(first, 'Speaker 1', 'Bob');
  const folder = await made.record({ tracks: { app: [said('Bob', 1)] } });
  made.pace.hold('speech');
  const running = made.app.meetings.transcribe(folder);
  await made.pace.reached('speech');
  const finish = async () => {
    made.pace.release('speech');
    return running;
  };
  return { ...made, first, folder, finish };
}

async function finished(made: Awaited<ReturnType<typeof held>>) {
  const result = await made.finish();
  assert.ok(!('refused' in result) && result.outcome === 'done', JSON.stringify(result));
  return result.folder!;
}

test('a person renamed while the models work carries the new name in that meeting too', async (t) => {
  const made = await held(t);
  await made.app.people.rename('Bob', 'Robert');
  assert.deepEqual(await made.speakers(await finished(made)), ['Robert']);
});

test('a person forgotten while the models work is not named by their transcription', async (t) => {
  const made = await held(t);
  await made.app.people.forget('Bob');
  assert.deepEqual(await made.speakers(await finished(made)), ['Speaker 1']);
});

test('a meeting cannot be moved while it is transcribed', async (t) => {
  const made = await held(t);
  const moved = await made.app.meetings.move(made.folder, 'Other');
  assert.ok(typeof moved === 'object' && moved.refused === 'still being recorded or transcribed');
  await finished(made);
});

test('a meeting deleted while the models work is left alone', async (t) => {
  const made = await held(t);
  assert.equal(await made.app.meetings.delete(made.folder), 'deleted');
  assert.deepEqual(await made.finish(), { outcome: 'nothing' });
  assert.equal(await made.files.info(made.folder), null);
});

test('of two changes that meet at the lock the second waits for the first, and both stand', async (t) => {
  const made = await openWorld({ config: { you: 'Alice' } });
  t.after(made.close);
  const folder = await made.meeting({ tracks: { app: [said('Bob', 1), said('Carol', 5)] } });
  made.pace.hold('write');
  const first = made.app.meetings.nameVoice(folder, 'app:0', 'Bob');
  await made.pace.reached('write');
  const waiting = made.clock.asleep();
  const second = made.app.meetings.nameVoice(folder, 'app:1', 'Carol');
  await waiting;
  made.pace.release('write');
  await first;
  made.clock.pass(500);
  await second;
  assert.deepEqual(await made.speakers(folder), ['Bob', 'Carol']);
});

test('a change that finds the lock held for 30 seconds gives up and changes nothing', async (t) => {
  const made = await openWorld({ config: { you: 'Alice' } });
  t.after(made.close);
  const folder = await made.meeting({ tracks: { app: [said('Bob', 1), said('Carol', 5)] } });
  made.pace.hold('write');
  const first = made.app.meetings.nameVoice(folder, 'app:0', 'Bob');
  await made.pace.reached('write');
  let waiting = made.clock.asleep();
  let answer: unknown;
  const second = made.app.meetings.nameVoice(folder, 'app:1', 'Carol').then((result) => { answer = result; });
  for (let passed = 0; passed < 30_000; passed += 500) {
    await waiting;
    assert.equal(answer, undefined, `gave up after ${passed} ms`);
    waiting = made.clock.asleep();
    made.clock.pass(500);
  }
  await second;
  assert.deepEqual(answer, { refused: 'another change is being made; try again', kind: 'refused' });
  made.pace.release('write');
  await first;
  assert.deepEqual(await made.speakers(folder), ['Bob', 'Speaker 1']);
});
