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

test('a missing model or wrong settings leave a meeting waiting and cost no attempt', async (t) => {
  const made = await world(t);
  const folder = await made.record({ tracks: { app: [said('Bob', 1)] } });
  made.speech.lacks(['speaker model']);
  assert.deepEqual(await made.app.meetings.transcribe(folder), { outcome: 'waits', why: 'the speaker model is missing, run stenographer up' });
  await made.files.write(`${made.root}/config/config.json`, '{');
  assert.deepEqual(await made.app.meetings.transcribe(folder), { outcome: 'waits', why: 'config.json cannot be read' });
  const meeting = await meetingAt(made, folder);
  assert.deepEqual([meeting.status, meeting.waits, meeting.attempts], ['recorded', 'settings', undefined]);
});

test('a transcription cut off three times fails, and the sound stays', async (t) => {
  const made = await world(t);
  const folder = await made.record({ tracks: { app: [said('Bob', 1)] } });
  await made.files.write(`${folder}/meeting.json`, JSON.stringify({ ...(await meetingAt(made, folder)), status: 'transcribing', attempts: 3 }));
  const result = await made.app.meetings.transcribe(folder);
  assert.ok(!('refused' in result) && result.outcome === 'failed');
  assert.equal((await made.files.list(folder)).length, 2);
});

test('a meeting deleted while the models work is left alone', async (t) => {
  const made = await world(t);
  const folder = await made.record({ tracks: { app: [said('Bob', 1)] } });
  made.pace.hold('speech');
  const running = made.app.meetings.transcribe(folder);
  await made.pace.reached('speech');
  assert.equal(await made.app.meetings.delete(folder), 'deleted');
  made.pace.release('speech');
  assert.deepEqual(await running, { outcome: 'nothing' });
  assert.equal(await made.files.info(folder), null);
  assert.equal(made.queue.asked.length, 2);
});

test('nobody spoke: the folder goes and a notification says so', async (t) => {
  const made = await world(t);
  const folder = await made.record({ tracks: { app: [] } });
  await done(made, folder);
  assert.equal(await made.files.info(folder), null);
  assert.deepEqual(made.notice.shown, ['Nobody spoke at 09:00: the recording is deleted']);
});

test('a sentence asked for in parts is cut once, and goes with its meeting', async (t) => {
  const made = await world(t);
  const folder = await made.record({ tracks: { app: [said('Bob', 1)] } });
  const { id } = await meetingAt(made, folder);
  const first = await made.app.meetings.sentence(id, 'app', 1, 4);
  assert.ok(first instanceof Uint8Array);
  assert.equal(await made.app.meetings.sentence(id, 'app', 1, 4), first);
  await made.app.meetings.delete(folder);
  assert.ok('refused' in (await made.app.meetings.sentence(id, 'app', 1, 4)));
});

test('a meeting deleted or moved after the app asked for it is nothing to transcribe, and no failure', async (t) => {
  const made = await world(t);
  const deleted = await made.record({ tracks: { app: [said('Bob', 1)] } });
  assert.equal(await made.app.meetings.delete(deleted), 'deleted');
  assert.deepEqual(await made.app.meetings.transcribe(deleted), { outcome: 'nothing' });
  const moved = await made.record({ started: '2031-03-10T11:00:00.000Z', tracks: { app: [said('Bob', 1)] } });
  const { id } = await meetingAt(made, moved);
  assert.equal(await made.app.meetings.move(moved, 'Private'), 'moved');
  assert.deepEqual(await made.app.meetings.transcribe(moved), { outcome: 'nothing' });
  assert.deepEqual(made.notice.shown, []);
  const [found] = (await made.app.meetings.all()).filter(({ meeting }) => meeting.id === id);
  await done(made, found!.folder);
  const byHand = await made.app.meetings.handOver(moved);
  assert.ok('refused' in byHand && byHand.refused === 'no such meeting');
});
