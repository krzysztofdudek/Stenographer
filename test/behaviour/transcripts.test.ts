import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { openWorld, said } from '../../sim/world.ts';
import { piecesFor } from '../../src/meetings/domain/clips.ts';

const config = { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }, { name: 'Private', learnVoices: false }] };
async function world(t: TestContext) {
  const made = await openWorld({ config });
  t.after(made.close);
  return made;
}

test('the transcript says who said what, marks what was unsure and leaves the echo out', async (t) => {
  const made = await world(t);
  const folder = await made.meeting({
    windows: ['Meeting compact view | Sprint review'],
    tracks: {
      mic: [said('Alice', 2, 'Good morning, let us start with the release.'), said('Alice', 11, 'The release goes out on Monday, not Friday.'), said('Alice', 20, 'Fine, I will prepare the list.')],
      app: [said('Bob', 6, 'Can we talk about the release date?'), said('Bob', 11, 'The release goes out on Monday, not on Friday.'), said('Carol', 15, 'The tests may not be ready.', { unclear: true })],
    },
  });
  const lines = await made.lines(folder);
  assert.deepEqual(lines.map((one) => [one.speaker, one.author, one.voice]), [
    ['Alice', 'me', 'mic:0'], ['Speaker 1', 'person', 'app:0'], ['Speaker 1', 'person', 'app:0'], ['Speaker 2', 'person', 'app:1'], ['Alice', 'me', 'mic:0'],
  ]);
  assert.equal(lines[0].at, '2031-03-10T09:00:02.000Z');
  assert.equal(lines[3].unclear, true);
  const markdown = await made.textOf(`${folder}/Transcript.md`);
  assert.match(markdown, /^# Sprint review/);
  assert.match(markdown, /\*\*00:00:02 Alice:\*\* Good morning/);
  assert.match(markdown, /\[unclear: The tests may/);
  const meeting = await made.meetingAt(folder);
  assert.equal(meeting.status, 'done');
  assert.deepEqual(meeting.speakers, { Alice: 'mic:0', 'Speaker 1': 'app:0', 'Speaker 2': 'app:1' });
  const library = await made.library();
  assert.equal(library.me.length, 1, 'their own voice is learnt from the microphone');
  assert.ok(!(await made.textOf(`${folder}/Transcript.jsonl`)).includes('embedding'), 'no voice print in a transcript');
  assert.deepEqual((await made.files.list(meeting.copy)).map(({ name }) => name).sort(), ['Transcript.jsonl', 'Transcript.md']);
});

test('a voice named once is known in the next meeting, and "was not there" holds until it is named again', async (t) => {
  const made = await world(t);
  const first = await made.meeting({ tracks: { app: [said('Bob', 1)] } });
  assert.equal(await made.app.meetings.nameSpeaker(first, 'Speaker 1', 'Bob'), 1);
  assert.match(await made.textOf(`${(await made.meetingAt(first)).copy}/Transcript.md`), /Bob:/);

  const next = await made.meeting({ started: '2031-03-10T10:00:00.000Z', tracks: { mic: [said('Alice', 1)], app: [said('Bob', 4), said('Carol', 8), said('Bob', 11, 'See you.', { split: 'other half' })] } });
  assert.deepEqual(await made.speakers(next), ['Alice', 'Bob', 'Speaker 1', 'Bob']);

  assert.equal(await made.app.meetings.markAbsent(next, 'Bob'), 1);
  assert.deepEqual(await made.speakers(next), ['Alice', 'Speaker 1', 'Speaker 2', 'Speaker 3']);
  const meeting = await made.meetingAt(next);
  assert.ok(!('Bob' in meeting.speakers));
  assert.ok(!(await made.textOf(`${meeting.copy}/Transcript.md`)).includes('Bob:'));
  await made.app.meetings.nameSpeaker(first, 'Bob', 'Bob');
  assert.deepEqual(await made.speakers(next), ['Alice', 'Speaker 1', 'Speaker 2', 'Speaker 3'], 'the library changing brings nobody back');
  assert.deepEqual(await made.app.meetings.markAbsent(next, 'Alice'), { refused: 'Alice is you: your voice comes from your microphone', kind: 'refused' });
  await made.app.meetings.nameSpeaker(next, 'Speaker 1', 'Bob');
  assert.deepEqual(await made.speakers(next), ['Alice', 'Bob', 'Speaker 1', 'Bob']);
});

test('an imported recording with everyone in one track knows the person\'s own voice and numbers the rest', async (t) => {
  const made = await world(t);
  await made.meeting({ tracks: { mic: [said('Alice', 1)] } });
  const file = `${made.root}/2031-02-20 12-34-06.mp4`;
  await made.files.write(file, JSON.stringify({ seconds: 20, sentences: [said('Dan', 1), said('Alice', 5), said('Alice', 9, 'The eleventh works.', { split: 'other half' })] }));
  const imported = await made.app.meetings.importFile(file, { area: 'Work', title: null });
  assert.ok(!('refused' in imported), JSON.stringify(imported));
  assert.ok(imported.folder.endsWith('/Work/2031.02.20 12.34 - Meeting'), imported.folder);
  const result = await made.app.meetings.transcribe(imported.folder);
  assert.ok(!('refused' in result) && result.outcome === 'done');
  assert.deepEqual((await made.lines(result.folder!)).map((one) => [one.speaker, one.author]), [['Speaker 1', 'unknown'], ['Alice', 'me'], ['Alice', 'me']]);
});

test('the queue is asked to rest for the length of the recording and told when it ends', async (t) => {
  const made = await world(t);
  const folder = await made.record({ tracks: { mic: [said('Alice', 1)] } });
  await made.files.write(`${folder}/meeting.json`, JSON.stringify({ ...(await made.meetingAt(folder)), ended: '2031-03-10T09:04:12.000Z' }));
  await made.app.meetings.transcribe(folder);
  const id = made.queue.asked[0]!.split(' ')[1];
  assert.deepEqual(made.queue.asked, [`out ${id} 23m`, `in ${id}`]);
});

test('a deleted meeting leaves no folder, copy, print, sample or answer behind', async (t) => {
  const made = await world(t);
  const folder = await made.meeting({ tracks: { app: [said('Bob', 1)] } });
  const { id, copy } = await made.meetingAt(folder);
  const seen = await made.app.screens.ears();
  assert.ok(!('refused' in seen) && seen.question);
  const { key, asks, guess } = seen.question;
  await made.app.people.ears.answer({ key, asks, guess, label: '?noise' });
  await made.app.people.ears.settled();
  assert.equal((await made.files.list(`${made.data}/samples/${id}`)).length, 1, 'a clip of the others is kept when the sound goes');
  assert.equal(await made.app.meetings.delete(folder), 'deleted');
  for (const gone of [folder, copy, `${made.data}/voices/${id}.json`, `${made.data}/samples/${id}`]) assert.equal(await made.files.info(gone), null, gone);
  assert.equal(await made.textOf(`${made.data}/labels.jsonl`), '');
});

test('tidy removes the sound a crash left beside a finished transcript, and keeps a clip of it', async (t) => {
  const made = await world(t);
  const folder = await made.meeting({ tracks: { app: [said('Bob', 1)] } });
  const { id } = await made.meetingAt(folder);
  await made.files.remove(`${made.data}/samples/${id}`);
  await made.files.write(`${folder}/Recording - call 001.caf`, JSON.stringify({ seconds: 30, sentences: [said('Bob', 1)] }));
  assert.deepEqual(await made.app.tidy(), { removed: 1 });
  assert.equal(await made.files.info(`${folder}/Recording - call 001.caf`), null);
  assert.equal((await made.files.list(`${made.data}/samples/${id}`)).length, 1);
  assert.ok(await made.files.info(`${folder}/Transcript.md`));
});

test('no sample is written when the cut holds no sound', async (t) => {
  const made = await world(t);
  const folder = await made.meeting({ tracks: { app: [said('Bob', 1)] } });
  const { id } = await made.meetingAt(folder);
  await made.files.remove(`${made.data}/samples/${id}`);
  await made.files.write(`${folder}/Recording - call 001.caf`, JSON.stringify({ seconds: 30, sentences: [] }));
  assert.deepEqual(await made.app.tidy(), { removed: 1 });
  assert.deepEqual(await made.files.list(`${made.data}/samples/${id}`), []);
});

test('a line is cut from the piece that holds most of it, then from those before, then from those that begin inside it', () => {
  const pieces = [0, 300, 302, 303, 600].map((at) => ({ at }));
  assert.deepEqual(piecesFor(pieces, 299.99, 304).map(({ at }) => at), [300, 0, 302, 303]);
  assert.deepEqual(piecesFor(pieces, 301.99, 306).map(({ at }) => at), [303, 302, 300, 0]);
  assert.deepEqual(piecesFor([{ at: 10 }], 3, 4), []);
});

test('the title comes from the meeting\'s own window, never from a chat beside it', async (t) => {
  const made = await openWorld({ config: { you: 'Alice', callPrograms: [{ name: 'Calls', bundleIds: ['x'], titlePatterns: ['^Meeting compact view \\| (.+)$'], ignoreTitles: ['^Bob '] }] } });
  t.after(made.close);
  const title = async (hour: number, windows: string[]) => (await made.meetingAt(await made.meeting({ app: 'Calls', started: `2031-03-10T${hour}:00:00.000Z`, windows, tracks: { app: [said('Bob', 1)] } }))).title;
  assert.equal(await title(10, ['Chat | Bob Example', 'Meeting compact view | Plan: next/last']), 'Plan  nextlast');
  assert.equal(await title(11, ['Chat | Weekly', 'Meeting compact view | Bob Example']), 'Meeting');
});

test('what was said after the meeting ended is written down, copied and kept nowhere', async (t) => {
  const made = await world(t);
  const folder = await made.meeting({
    tracks: {
      mic: [said('Alice', 1795, 'Goodbye then.'), said('Alice', 1805, 'What I really think of Bob.')],
      app: [said('Bob', 1790, 'Goodbye.'), said('Carol', 1810, 'Is he gone?')],
    },
  });
  assert.deepEqual((await made.lines(folder)).map((one) => one.text), ['Goodbye.', 'Goodbye then.']);
  const library = await made.library();
  assert.equal(library.me.length, 1);
  assert.doesNotMatch(await made.textOf(`${(await made.meetingAt(folder)).copy}/Transcript.md`), /really|gone/);
});
