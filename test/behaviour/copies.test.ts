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

test('a second meeting of the same name keeps its own copy', async (t) => {
  const made = await world(t);
  const record = async (words: string) => done(made, await made.record({ windows: ['Meeting compact view | Sync'], started: '2031-03-10T09:00:00.000Z', tracks: { app: [said('Bob', 1, words)] } }));
  const first = await record('One.');
  const folderCopy = (await meetingAt(made, first)).copy;
  await made.files.move(first, `${made.data}/meetings/Older/first`);
  const second = await record('Two.');
  const other = (await meetingAt(made, second)).copy;
  assert.equal(other, `${folderCopy} (2)`);
  assert.match(text(await made.files.read(`${folderCopy}/Transcript.md`)), /One\./);
});

const sync = async (made: Awaited<ReturnType<typeof world>>) => done(made, await made.record({ windows: ['Meeting compact view | Sync'], started: '2031-03-10T09:00:00.000Z', tracks: { app: [said('Bob', 1)] } }));

test('a copy the person changed is theirs: not written over, not deleted, and said so', async (t) => {
  const made = await world(t);
  const folder = await sync(made);
  const { copy } = await meetingAt(made, folder);
  await made.files.write(`${copy}/Transcript.md`, 'my own notes');
  await made.app.meetings.nameSpeaker(folder, 'Speaker 1', 'Bob');
  await made.app.tidy();
  assert.equal(text(await made.files.read(`${copy}/Transcript.md`)), 'my own notes');
  const after = await meetingAt(made, folder);
  assert.deepEqual([after.copy, after.copyError], [copy, `Your changed copy in ${copy} is left as it is.`]);
  assert.equal(await made.app.meetings.delete(folder), `deleted. Your changed copy in ${copy} is left as it is.`);
  assert.equal(text(await made.files.read(`${copy}/Transcript.md`)), 'my own notes');
});

test('a meeting deleted while its area\'s folder is away goes, the copy is told and taken when the folder is back', async (t) => {
  const made = await world(t);
  const folder = await sync(made);
  const { copy } = await meetingAt(made, folder);
  await made.files.move(`${made.root}/notes`, `${made.root}/away`);
  assert.match(String(await made.app.meetings.delete(folder)), /^deleted\. The copy in .* still stands: its folder is not there\./);
  await made.app.tidy();
  assert.equal(await made.files.info(`${made.root}/notes`), null, 'the folder that is away is not made again');
  await made.files.move(`${made.root}/away`, `${made.root}/notes`);
  await made.app.tidy();
  assert.equal(await made.files.info(copy), null);
});

test('forgetting and moving while an area\'s folder is away say which copy still stands', async (t) => {
  const made = await world(t);
  const folder = await sync(made);
  await made.app.meetings.nameSpeaker(folder, 'Speaker 1', 'Bob');
  const { copy } = await meetingAt(made, folder);
  await made.files.move(`${made.root}/notes`, `${made.root}/away`);
  const forgotten = await made.app.people.forget('Bob');
  assert.ok(!('refused' in forgotten));
  assert.deepEqual(forgotten.stands, [`The copy in ${copy} still stands: its folder is not there. It is removed when the folder is back.`]);
  const now = (await made.app.meetings.all())[0]!.folder;
  assert.match(String(await made.app.meetings.move(now, 'Private')), /^moved\. The copy in .* still stands/);
  await made.files.move(`${made.root}/away`, `${made.root}/notes`);
  await made.app.tidy();
  assert.equal(await made.files.info(copy), null);
});
