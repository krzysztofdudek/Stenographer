import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld } from '../../sim/world.ts';

const said = (who: string, start: number) => ({ who, start, end: start + 3, text: `${who} says something at ${start}.` });

test('each line says its meeting; tidy adds it to a transcript that lacks it, and to the copy, unless the person changed that', async (t) => {
  const made = await openWorld({ config: { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }] } });
  t.after(made.close);
  const text = async (path: string) => new TextDecoder().decode((await made.files.read(path))!);
  const lines = async (folder: string) => (await text(`${folder}/Transcript.jsonl`)).trim().split('\n').map((line) => JSON.parse(line));
  const transcribed = async (windows: string, started: string) => {
    const done = await made.app.meetings.transcribe(await made.record({ windows: [`Meeting compact view | ${windows}`], started, tracks: { app: [said('Bob', 1), said('Bob', 7)] } }));
    assert.ok(!('refused' in done) && done.outcome === 'done', JSON.stringify(done));
    const meeting = JSON.parse(await text(`${done.folder}/meeting.json`));
    return { folder: done.folder!, id: meeting.id as string, copy: meeting.copy as string };
  };
  const one = await transcribed('Sync', '2031-03-10T09:00:00.000Z');
  const two = await transcribed('Review', '2031-03-11T09:00:00.000Z');
  for (const line of await lines(one.folder)) {
    assert.equal(Object.keys(line)[0], 'meeting');
    assert.equal(line.meeting, one.id);
    assert.equal(Date.parse(line.at) - line.start * 1000, Date.parse('2031-03-10T09:00:00.000Z'));
  }

  // One answer, to be taken back after tidy has written.
  const asked = await made.app.screens.ears();
  assert.ok(!('refused' in asked) && asked.question);
  const { key, asks, guess } = asked.question;
  assert.equal(await made.app.people.ears.answer({ key, asks, guess, label: 'Bob' }), null);
  await made.app.people.ears.settled();
  const answered = await made.app.screens.ears();
  assert.ok(!('refused' in answered) && answered.said);

  // As a version before the field left them; in one, the person has written into the copy.
  const older = async (folder: string) => (await lines(folder)).map(({ meeting: _, ...line }) => `${JSON.stringify(line)}\n`).join('');
  for (const { folder, copy } of [one, two]) {
    const written = await older(folder);
    await made.files.write(`${folder}/Transcript.jsonl`, written);
    await made.files.write(`${copy}/Transcript.jsonl`, written);
  }
  const record = `${made.data}/copies.json`;
  const kept = JSON.parse(await text(record));
  // Nothing is noted of the first copy, so it is not taken for one the person changed.
  delete kept.written[one.copy];
  await made.files.write(record, JSON.stringify(kept));
  await made.files.write(`${two.copy}/Transcript.md`, 'my own notes');
  const markdown = await text(`${one.folder}/Transcript.md`);
  const before = JSON.parse(await text(`${made.data}/voices.json`));

  assert.deepEqual(await made.app.tidy(), { removed: 0 });
  assert.deepEqual((await lines(one.folder)).map(({ meeting }) => meeting), [one.id, one.id]);
  assert.deepEqual((await lines(one.copy)).map(({ meeting }) => meeting), [one.id, one.id]);
  assert.equal(await text(`${one.folder}/Transcript.md`), markdown);
  assert.equal(Object.keys((await lines(one.folder))[0])[0], 'meeting');
  assert.deepEqual((await lines(two.folder)).map(({ meeting }) => meeting), [two.id, two.id]);
  assert.deepEqual((await lines(two.copy)).map(({ meeting }) => meeting), [undefined, undefined]);
  assert.equal(await text(`${two.copy}/Transcript.md`), 'my own notes');
  assert.deepEqual(JSON.parse(await text(`${made.data}/voices.json`)), before);
  const after = await made.app.screens.ears();
  assert.ok(!('refused' in after));
  assert.deepEqual(after.said, answered.said); // the sentence, and what "undo" would take back
  assert.equal(await made.app.people.ears.undo(answered.said!.at!), null);
});
