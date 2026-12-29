import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { openWorld } from '../../sim/world.ts';

const said = (who: string, start: number, text = `${who} says something at ${start}.`) => ({ who, start, end: start + 3, text });
const text = (bytes: Uint8Array | null) => new TextDecoder().decode(bytes!);

async function world(t: TestContext, config: unknown = { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }, { name: 'Private', learnVoices: false }] }) {
  const made = await openWorld({ config });
  t.after(made.close);
  return made;
}

async function done(made: Awaited<ReturnType<typeof world>>, folder: string) {
  const result = await made.app.meetings.transcribe(folder);
  assert.ok(!('refused' in result) && result.outcome === 'done', JSON.stringify(result));
  return result.folder!;
}

const speakers = async (made: Awaited<ReturnType<typeof world>>, folder: string) => (text(await made.files.read(`${folder}/Transcript.jsonl`))).trim().split('\n').map((line) => JSON.parse(line).speaker);
const meetingAt = async (made: Awaited<ReturnType<typeof world>>, folder: string) => JSON.parse(text(await made.files.read(`${folder}/meeting.json`)));

test('an answer in Ears names the voice, and learn makes the print from samples', async (t) => {
  const made = await world(t);
  const folder = await done(made, await made.record({ tracks: { app: [said('Bob', 1), said('Bob', 8)] } }));
  const seen = await made.app.screens.ears();
  assert.ok(!('refused' in seen) && seen.question);
  const { key, asks, guess } = seen.question;
  assert.equal(await made.app.people.ears.answer({ key, asks, guess, label: 'Bob' }), null);
  await made.app.people.ears.settled();
  assert.deepEqual(await speakers(made, folder), ['Bob', 'Bob']);
  const learnt = await made.app.people.learn();
  assert.deepEqual(learnt, { people: 1, samples: 1, meetings: 0, left: 0 });
});

test('a voice whose samples have no sound is not asked about', async (t) => {
  const made = await world(t);
  const folder = await done(made, await made.record({ tracks: { app: [said('Bob', 1), said('Bob', 8)] } }));
  const { id } = await meetingAt(made, folder);
  for (const { name } of await made.files.list(`${made.data}/samples/${id}`)) await made.files.write(`${made.data}/samples/${id}/${name}`, new Uint8Array(78));
  const seen = await made.app.screens.ears();
  assert.ok(!('refused' in seen));
  assert.equal(seen.question, null);
  assert.deepEqual(seen.left, [{ why: 'no sample', voices: 1, lines: 2 }]);
});

test('learn goes on past a sample without sound and says how many it left out', async (t) => {
  const made = await world(t);
  await done(made, await made.record({ tracks: { app: [said('Bob', 1), said('Carol', 8), said('Bob', 15), said('Carol', 22), said('Bob', 29)] } }));
  for (const label of ['Bob', 'Carol']) {
    const seen = await made.app.screens.ears();
    assert.ok(!('refused' in seen) && seen.question);
    const { key, asks, guess } = seen.question;
    assert.equal(await made.app.people.ears.answer({ key, asks, guess, label }), null);
    await made.app.people.ears.settled();
  }
  const [first] = text(await made.files.read(`${made.data}/labels.jsonl`)).trim().split('\n').map((line) => JSON.parse(line));
  await made.files.write(`${made.data}/samples/${first.clip}`, new Uint8Array());
  assert.deepEqual(await made.app.people.learn(), { people: 1, samples: 1, meetings: 0, left: 1 });
  assert.deepEqual(Object.keys((await made.library()).people).sort(), ['Bob', 'Carol'], 'whose only sample has no sound keeps the print');
});

test('another area that learns nothing teaches nothing, not even the person\'s own voice', async (t) => {
  const made = await world(t);
  await done(made, await made.record({ area: 'Private', tracks: { mic: [said('Alice', 1)] } }));
  assert.deepEqual(JSON.parse(text(await made.files.read(`${made.data}/voices.json`))).me, []);
});
