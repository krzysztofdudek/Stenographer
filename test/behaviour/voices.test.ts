import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { openWorld, said } from '../../sim/world.ts';

/** Bob, Carol and Dan are known by name from an earlier meeting. */
async function world(t: TestContext) {
  const made = await openWorld({ config: { you: 'Alice', areas: [{ name: 'Work' }, { name: 'Private', learnVoices: false }] } });
  t.after(made.close);
  const first = await made.meeting({ started: '2031-03-09T09:00:00.000Z', tracks: { app: [said('Bob', 1), said('Carol', 5), said('Dan', 9)] } });
  for (const [at, name] of ['Bob', 'Carol', 'Dan'].entries()) await made.app.meetings.nameVoice(first, `app:${at}`, name);
  return made;
}

test('a sentence the split gave to another voice goes by its own print', async (t) => {
  const made = await world(t);
  const folder = await made.meeting({ tracks: { app: [said('Bob', 1), said('Carol', 5, 'Mine.', { split: 'Bob' }), said('Bob', 9)] } });
  assert.deepEqual(await made.speakers(folder), ['Bob', 'Carol', 'Bob']);
  assert.deepEqual((await made.meetingAt(folder)).speakers, { Bob: 'app:0', Carol: null });
  const named = await made.app.meetings.nameSpeaker(folder, 'Carol', 'Erin');
  assert.ok(typeof named === 'object' && /only a few utterances/.test(named.refused));
});

test('what was heard by ear beats the voice and the print, also when the utterance is cut a little differently', async (t) => {
  const made = await world(t);
  const folder = await made.record({ tracks: { app: [said('Bob', 1), said('Carol', 5, 'Heard.', { split: 'Bob' }), said('Bob', 9)] } });
  const { id } = await made.meetingAt(folder);
  const answer = (start: number, end: number, label: string) => JSON.stringify({ key: `${id}@${start}`, meeting: id, track: 'app', voice: `${id}:app:0`, start, end, label, at: 'x' });
  await made.files.write(`${made.data}/labels.jsonl`, `${answer(5.2, 7.8, 'Dan')}\n${answer(9, 12, '?noise')}\n`);
  const result = await made.app.meetings.transcribe(folder);
  assert.ok(!('refused' in result) && result.outcome === 'done');
  assert.deepEqual(await made.speakers(result.folder!), ['Bob', 'Dan', 'Bob']);
});

test('a voice named by hand keeps its name against the print of a sentence, and an area that learns none teaches none', async (t) => {
  const made = await world(t);
  const folder = await made.meeting({ area: 'Private', tracks: { app: [said('Erin', 1), said('Carol', 5, 'Mine.', { split: 'Erin' })] } });
  assert.deepEqual(await made.speakers(folder), ['Speaker 1', 'Carol']);
  await made.app.meetings.nameSpeaker(folder, 'Speaker 1', 'Erin');
  assert.deepEqual(await made.speakers(folder), ['Erin', 'Erin']);
  assert.equal((await made.meetingAt(folder)).manual['app:0'], 'Erin');
  assert.equal((await made.library()).people.Erin, undefined);
});
