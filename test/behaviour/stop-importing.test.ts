import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { meetingsOnDisk } from '../../sim/checks.ts';
import { openWorld, said } from '../../sim/world.ts';

async function world(t: TestContext) {
  const made = await openWorld({ config: { you: 'Alice' } });
  t.after(made.close);
  return made;
}

// What the app does at its next start with a meeting left `recording` is the app's to test.
test('an import stopped at any write leaves the file, and importing again works', async (t) => {
  const made = await world(t);
  const file = `${made.root}/2031-02-20 12-34-06.mp4`;
  await made.files.write(file, JSON.stringify({ seconds: 20, sentences: [said('Dan', 1)] }));
  const left: string[] = [];
  for (let write = 1; ; write++) {
    made.files.killAtWrite(write);
    await made.app.meetings.importFile(file, { area: 'Work', title: null }).catch(() => {});
    const died = made.files.revive();
    await made.app.tidy();
    left.push((await meetingsOnDisk(made)).map(({ meeting }) => meeting.status).join());
    for (const { folder } of await meetingsOnDisk(made)) await made.files.remove(folder);
    assert.ok(await made.files.info(file), `write ${write}`);
    if (!died) break;
  }
  assert.deepEqual(left, ['', 'recording', 'recording', 'recorded']);
});

test('learn stopped at any write is done by the next one', async (t) => {
  const made = await world(t);
  const folder = await made.meeting({ tracks: { app: [said('Bob', 1)] } });
  const seen = await made.app.screens.ears();
  assert.ok(!('refused' in seen) && seen.question);
  const { key, asks, guess } = seen.question;
  await made.app.people.ears.answer({ key, asks, guess, label: 'Bob' });
  await made.app.people.ears.settled();
  for (let write = 1; ; write++) {
    made.files.killAtWrite(write);
    await made.app.people.learn().catch(() => {});
    const died = made.files.revive();
    assert.equal((await made.library()).people.Bob.length, 1, `write ${write}`);
    await made.app.people.learn();
    assert.deepEqual(await made.speakers(folder), ['Bob'], `write ${write}`);
    if (!died) break;
  }
});
