import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { openWorld, said } from '../../sim/world.ts';

async function world(t: TestContext) {
  const made = await openWorld({ config: { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }] } });
  t.after(made.close);
  const folder = await made.meeting({ tracks: { app: [said('Bob', 1)] } });
  return { ...made, folder };
}

/** Stops the change at each of its writes in turn; `back` takes it back for the next round. */
async function atEachWrite(made: Awaited<ReturnType<typeof world>>, change: () => Promise<unknown>, standing: (write: number) => Promise<void>, back: () => Promise<unknown>) {
  for (let write = 1; ; write++) {
    made.files.killAtWrite(write);
    await change().catch(() => {});
    const died = made.files.revive();
    await made.app.tidy();
    await standing(write);
    await back();
    if (!died) return write;
  }
}

test('a renaming stopped at any write is either not begun or finished by tidy', async (t) => {
  const made = await world(t);
  await made.app.meetings.nameSpeaker(made.folder, 'Speaker 1', 'Bob');
  const writes = await atEachWrite(made, () => made.app.people.rename('Bob', 'Carol'), async (write) => {
    const [name] = await made.speakers(made.folder);
    assert.deepEqual(Object.keys((await made.library()).people), [name], `write ${write}`);
    assert.deepEqual((await made.meetingAt(made.folder)).manual, { 'app:0': name }, `write ${write}`);
    assert.deepEqual((await made.meetingAt(made.folder)).speakers, { [name!]: 'app:0' }, `write ${write}`);
    assert.ok((await made.textOf(`${made.folder}/Transcript.md`)).includes(`${name}:`), `write ${write}: the text`);
    assert.ok((await made.textOf(`${(await made.meetingAt(made.folder)).copy}/Transcript.md`)).includes(`${name}:`), `write ${write}: the copy`);
  }, () => made.app.people.rename('Carol', 'Bob'));
  assert.ok(writes > 4);
});

test('a naming stopped at any write is done when it is asked again', async (t) => {
  const made = await world(t);
  const writes = await atEachWrite(made, () => made.app.meetings.nameVoice(made.folder, 'app:0', 'Bob'), async (write) => {
    await made.app.meetings.nameVoice(made.folder, 'app:0', 'Bob');
    assert.deepEqual(await made.speakers(made.folder), ['Bob'], `write ${write}`);
    assert.equal((await made.library()).people.Bob.length, 1, `write ${write}`);
  }, () => made.app.meetings.markAbsent(made.folder, 'Bob'));
  assert.ok(writes > 3);
});

test('a deletion stopped at any write leaves the meeting or nothing of it, and works again', async (t) => {
  const made = await world(t);
  const { id, copy } = await made.meetingAt(made.folder);
  const seen = await made.app.screens.ears();
  assert.ok(!('refused' in seen) && seen.question);
  const { key, asks, guess } = seen.question;
  await made.app.people.ears.answer({ key, asks, guess, label: '?noise' });
  await made.app.people.ears.settled();
  made.files.killAtWrite(1);
  await made.app.meetings.delete(made.folder).catch(() => {});
  assert.ok(made.files.revive());
  assert.ok(await made.files.info(`${made.folder}/meeting.json`));
  assert.equal(await made.app.meetings.delete(made.folder), 'deleted');
  for (const gone of [made.folder, copy, `${made.data}/voices/${id}.json`, `${made.data}/samples/${id}`]) assert.equal(await made.files.info(gone), null, gone);
});
