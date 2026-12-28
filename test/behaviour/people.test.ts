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

test('a forgotten person leaves no name, print or sample behind', async (t) => {
  const made = await world(t);
  const folder = await done(made, await made.record({ tracks: { app: [said('Bob', 1), said('Bob', 8)] } }));
  await made.app.meetings.nameSpeaker(folder, 'Speaker 1', 'Bob');
  const forgotten = await made.app.people.forget('Bob');
  assert.ok(!('refused' in forgotten) && forgotten.samples > 0);
  assert.deepEqual(await speakers(made, folder), ['Speaker 1', 'Speaker 1']);
  assert.ok(!text(await made.files.read(`${made.data}/voices.json`)).includes('Bob'));
  assert.ok(!(await meetingAt(made, folder)).manual['app:0']);
});
