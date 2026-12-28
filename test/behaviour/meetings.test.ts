import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { openWorld } from '../../sim/world.ts';
import { whyBusy } from '../../src/meetings/domain/busy.ts';
import { folderName } from '../../src/meetings/domain/transcript.ts';
import status from '../messages/status.json' with { type: 'json' };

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

for (const one of status.cases)
  test(`busy: ${one.name}`, () => {
    const seen = one.app === 'running' ? { app: 'running' as const, pid: 4321, status: one.status } : { app: 'not-running' as const, status: one.status };
    assert.equal(whyBusy(seen, one.now, []) !== null, one.busy);
  });

test('a folder name holds no slash and no colon, and ends at 120 letters', () => {
  const name = folderName({ year: 2031, month: 3, day: 1, hour: 9, minute: 0, second: 0 }, `a/b: ${'c'.repeat(200)}`);
  assert.ok(!/[/:]/.test(name));
  assert.equal(name.length, 120);
});

test('a meeting is named, transcribed, copied, and a voice named once is known again', async (t) => {
  const made = await world(t);
  const first = await done(made, await made.record({ windows: ['Meeting compact view | Sprint review'], tracks: { mic: [said('Alice', 0)], app: [said('Bob', 6), said('Carol', 12)] } }));
  assert.ok(first.endsWith(' - Sprint review'), first);
  assert.deepEqual(await speakers(made, first), ['Alice', 'Speaker 1', 'Speaker 2']);
  assert.match(text(await made.files.read(`${first}/Transcript.md`)), /30 min, Microsoft Teams, Work\. Speakers: Alice, Speaker 1, Speaker 2\. Languages: en\./);
  assert.deepEqual((await made.files.list(first)).map(({ name }) => name).sort(), ['Transcript.jsonl', 'Transcript.md', 'meeting.json']);
  assert.deepEqual(made.notice.shown, ['Ready: Sprint review']);

  assert.equal(await made.app.meetings.nameSpeaker(first, 'Speaker 1', 'Bob'), 1);
  const copy = (await meetingAt(made, first)).copy;
  assert.match(text(await made.files.read(`${copy}/Transcript.md`)), /Bob:/);

  // A known person's name is no title, and the second meeting of a name gets a number in the copy's folder.
  made.clock.pass(60_000);
  const second = await done(made, await made.record({ windows: ['Meeting compact view | Bob'], tracks: { app: [said('Bob', 1)] } }));
  assert.ok(second.endsWith(' - Meeting'));
  assert.deepEqual(await speakers(made, second), ['Bob']);

  assert.equal(await made.app.meetings.markAbsent(second, 'Bob'), 1);
  assert.deepEqual(await speakers(made, second), ['Speaker 1']);
  assert.equal(await made.app.meetings.delete(second), 'deleted');
});
