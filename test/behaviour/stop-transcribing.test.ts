import assert from 'node:assert/strict';
import test from 'node:test';
import { meetingsOnDisk } from '../../sim/checks.ts';
import { openWorld, said } from '../../sim/world.ts';

test('a transcription stopped at any write is done by the next one, and no sound goes before its text stands', async (t) => {
  const made = await openWorld({ config: { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }] } });
  t.after(made.close);
  const stood = new Set<string>();
  for (let write = 1; ; write++) {
    await made.record({ tracks: { app: [said('Bob', 1, 'Kept.')] } });
    const [recorded] = await meetingsOnDisk(made);
    made.files.killAtWrite(write);
    await made.app.meetings.transcribe(recorded!.folder).catch(() => {});
    const died = made.files.revive();
    const [after, ...more] = await meetingsOnDisk(made);
    assert.equal(more.length, 0, `write ${write}`);
    const sound = (await made.files.list(after!.folder)).some(({ name }) => name.endsWith('.caf'));
    const text = (await made.textOf(`${after!.folder}/Transcript.jsonl`)).includes('Kept.');
    assert.ok(sound || text, `write ${write}: the sentence is nowhere`);
    stood.add(after!.meeting.status);
    assert.ok(!('refused' in ((await made.app.tidy()) as object)), `write ${write}`);
    await made.app.meetings.transcribe((await meetingsOnDisk(made))[0]!.folder);
    const [end] = await meetingsOnDisk(made);
    assert.equal(end!.meeting.status, 'done', `write ${write}`);
    assert.deepEqual((await made.files.list(end!.folder)).map(({ name }) => name).sort(), ['Transcript.jsonl', 'Transcript.md', 'meeting.json'], `write ${write}`);
    const copy = (await made.meetingAt(end!.folder)).copy;
    assert.ok((await made.textOf(`${copy}/Transcript.md`)).includes('Kept.'), `write ${write}: the copy`);
    await made.app.meetings.delete(end!.folder);
    if (!died) break;
  }
  assert.deepEqual([...stood].sort(), ['done', 'recorded', 'transcribing']);
});
