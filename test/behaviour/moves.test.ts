import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { openDay, type Day, type Description } from '../../sim/day.ts';
import { empty } from '../../sim/worlds/empty.ts';

async function day(t: TestContext, description: Description = empty) {
  const made = await openDay(description);
  t.after(() => made.move('end'));
  return made;
}

async function calling(made: Day, words = 'Can we talk about the date?') {
  await made.move('call', 'begins');
  await made.move('say', 'Bob', words);
}

const files = async (made: Day) => String(await made.move('look', 'files'));
const pieces = (made: Day) => [made.recorder.recording!.tracks.mic.length, made.recorder.recording!.tracks.app.length];

test('a new piece begins after five minutes and at a new device', async (t) => {
  const made = await day(t);
  await calling(made);
  await made.move('pass', '296s');
  assert.deepEqual(pieces(made), [1, 1]);
  await made.move('pass', '1s');
  assert.deepEqual(pieces(made), [2, 2]);
  await made.move('device', 'changes');
  assert.deepEqual(pieces(made), [3, 2]);
});

test('a pause ends and keeps the recording, records no call for an hour, and Record now still does', async (t) => {
  const made = await day(t);
  await calling(made);
  await made.move('choose', 'Pause for an hour');
  assert.match(await files(made), /^done /);
  await made.move('pass', '59m');
  assert.equal(made.recorder.recording, null);
  await made.move('choose', 'Record now', 'Private');
  await made.move('say', 'Carol', 'By hand.');
  await made.move('choose', 'Stop recording');
  assert.match(await files(made), /done Private\//);
  await made.move('pass', '1m');
  assert.ok(made.recorder.recording, 'the call goes on and the hour is over');
});

test('"Do not record this meeting" deletes it and leaves the call alone until 20 quiet seconds have passed', async (t) => {
  const made = await day(t);
  await calling(made);
  await made.move('choose', 'Do not record this meeting, delete it');
  await made.move('pass', '1m');
  assert.equal(await files(made), '');
  await made.move('call', 'ends');
  await made.move('pass', '19s');
  await made.move('call', 'begins');
  assert.equal(made.recorder.recording, null);
  await made.move('call', 'ends');
  await made.move('pass', '20s');
  await made.move('call', 'begins');
  assert.ok(made.recorder.recording);
});

test('after the app dies the meeting ends with its last piece and is transcribed at the next start', async (t) => {
  const made = await day(t);
  await calling(made);
  await made.move('app', 'dies');
  await made.move('pass', '1h');
  assert.match(await files(made), /^recording /);
  await made.move('app', 'starts');
  assert.match(await files(made), /^done /);
});

test('a missing model leaves meetings waiting until it is there', async (t) => {
  const made = await day(t);
  await made.move('speech', 'missing');
  await calling(made);
  await made.move('pass', '30s');
  await made.move('call', 'ends');
  await made.move('pass', '1h');
  assert.match(await files(made), /^recorded /);
  await made.move('speech', 'works');
  await made.move('pass', '2s');
  assert.match(await files(made), /^done /);
});

test('a failed transcription is tried once more after five minutes, then only when asked', async (t) => {
  const made = await day(t);
  await made.move('speech', 'fails');
  await calling(made);
  await made.move('pass', '30s');
  await made.move('call', 'ends');
  await made.move('pass', '20s');
  const attempts = async () => (await made.meetingAt((await made.app.meetings.all())[0]!.folder)).attempts;
  assert.equal(await attempts(), 1);
  await made.move('pass', '299s');
  assert.equal(await attempts(), 1);
  await made.move('pass', '1s');
  assert.equal(await attempts(), 2);
  await made.move('pass', '1h');
  assert.equal(await attempts(), 2);
  await made.move('speech', 'works');
  await made.move('press', 'Meeting');
  await made.move('press', 'Transcribe again');
  await made.move('pass', '2s');
  assert.match(await files(made), /^done /);
});

test('a transcription cut off twice is begun again, and the third time it fails', async (t) => {
  const made = await day(t);
  const folder = await made.record({ tracks: { app: [{ who: 'Bob', start: 1, end: 4, text: 'Hi.' }] } });
  const cutOff = async (attempts: number) => {
    await made.files.write(`${folder}/meeting.json`, JSON.stringify({ ...(await made.meetingAt(folder)), status: 'transcribing', attempts }));
    const result = await made.app.meetings.transcribe(folder);
    return 'refused' in result ? result.refused : result.outcome;
  };
  assert.equal(await cutOff(3), 'failed');
  assert.equal(await cutOff(2), 'done');
});

test('a full disk is said, and what is said then is not written down', async (t) => {
  const made = await day(t);
  await calling(made, 'Before.');
  await made.move('disk', 'full');
  await made.move('say', 'Bob', 'Lost.');
  assert.equal(made.recorder.error, 'the disk is full');
  await made.move('disk', 'free');
  await made.move('say', 'Bob', 'After.');
  await made.move('call', 'ends');
  await made.move('pass', '30s');
  assert.deepEqual(made.recorder.spoken.map(({ text }) => text), ['Before.', 'After.']);
});

test('a speaker is named and a meeting deleted in the window, by words', async (t) => {
  const made = await day(t);
  await calling(made);
  await made.move('title', 'Meeting compact view | Sync');
  await made.move('pass', '30s');
  await made.move('call', 'ends');
  await made.move('pass', '20s');
  await made.move('press', 'Sync');
  await made.move('press', 'Speaker 1');
  await made.move('type', 'Bob');
  assert.match(String(await made.move('look', 'window')), /Bob: Can we talk/);
  assert.equal(await made.move('press', 'Open'), null, 'the beginning of one control is enough');
  assert.equal(await made.move('press', 'Move to'), null);
  await made.move('press', 'Keep');
  assert.equal(await made.move('press', 'S'), 'S begins 3 controls: Sync, Show the folder, Settings');
  await made.move('press', 'Delete');
  await made.move('press', 'Keep');
  assert.match(await files(made), /Sync/);
  await made.move('press', 'Delete…');
  await made.move('press', 'Delete');
  assert.equal(await files(made), '');
});

test('a held transcription lets a move pass it, and goes on when released', async (t) => {
  const made = await day(t);
  await made.move('hold', 'speech');
  await calling(made);
  await made.move('pass', '30s');
  await made.move('call', 'ends');
  await made.move('pass', '20s');
  assert.match(await files(made), /^transcribing /);
  await made.move('release', 'speech');
  assert.match(await files(made), /^done /);
});
