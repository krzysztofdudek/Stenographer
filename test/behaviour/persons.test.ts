import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { openWorld, said } from '../../sim/world.ts';

async function world(t: TestContext) {
  const made = await openWorld({ config: { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }, { name: 'Private', learnVoices: false }] } });
  t.after(made.close);
  const folder = await made.meeting({ tracks: { mic: [said('Alice', 0)], app: [said('Bob', 6), said('Bobby', 12)] } });
  await made.app.meetings.nameVoice(folder, 'app:0', 'Bob');
  await made.app.meetings.nameVoice(folder, 'app:1', 'Bobby');
  return { ...made, folder };
}

test('two people become one and take a new name everywhere; the person keeps theirs', async (t) => {
  const made = await world(t);
  const merged = await made.app.people.rename('Bobby', 'Bob');
  assert.ok(!('refused' in merged) && merged.merged && merged.meetings === 1);
  let library = await made.library();
  assert.deepEqual(Object.keys(library.people).sort(), ['Bob']);
  assert.equal(library.people.Bob.length, 2, 'both voices are theirs now');
  assert.deepEqual((await made.meetingAt(made.folder)).manual, { 'app:0': 'Bob', 'app:1': 'Bob' });
  assert.deepEqual(await made.speakers(made.folder), ['Alice', 'Bob', 'Bob']);
  assert.match(await made.textOf(`${(await made.meetingAt(made.folder)).copy}/Transcript.md`), /Bob:/);

  const renamed = await made.app.people.rename('Bob', 'Robert Example');
  assert.ok(!('refused' in renamed) && !renamed.merged);
  library = await made.library();
  assert.deepEqual(Object.keys(library.people), ['Robert Example']);
  assert.deepEqual(await made.speakers(made.folder), ['Alice', 'Robert Example', 'Robert Example']);

  for (const refused of [made.app.people.rename('Alice', 'Ally'), made.app.people.forget('Alice'), made.app.people.rename('Robert Example', 'Speaker 3')]) assert.ok('refused' in (await refused as object));

  const forgotten = await made.app.people.forget('Robert Example');
  assert.ok(!('refused' in forgotten) && forgotten.samples === 2);
  assert.ok(!('Robert Example' in (await made.library()).people));
  assert.deepEqual(await made.speakers(made.folder), ['Alice', 'Speaker 1', 'Speaker 2']);
});

test('a moved meeting loses the copy of the area it left, and an area is a name and no path', async (t) => {
  const made = await world(t);
  const { copy } = await made.meetingAt(made.folder);
  assert.deepEqual(await made.app.meetings.move(made.folder, 'Private/../x'), { refused: 'give the area', kind: 'refused' });
  assert.equal(await made.app.meetings.move(made.folder, 'Private'), 'moved');
  const moved = made.folder.replace('/Work/', '/Private/');
  assert.equal(await made.files.info(made.folder), null);
  assert.equal(await made.files.info(copy), null);
  assert.equal((await made.meetingAt(moved)).area, 'Private');
  assert.deepEqual(Object.keys((await made.library()).people), [], 'what an area that learns nothing holds is taken back');
});

test('forgetting takes the name out of a title that is only that name, with folder and copy', async (t) => {
  const made = await openWorld({ config: { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }] } });
  t.after(made.close);
  const meet = (title: string, started: string) => made.meeting({ started, windows: [`Meeting compact view | ${title}`], tracks: { app: [said('Bob', 1)] } });
  const alone = await meet('Bob', '2031-03-10T09:00:00.000Z');
  const longer = await meet('Bob and the budget', '2031-03-11T09:00:00.000Z');
  await made.app.meetings.nameSpeaker(longer, 'Speaker 1', 'Bob');
  await made.app.people.forget('Bob');
  const listed = (await made.app.meetings.all()).map(({ folder, meeting }) => [folder.split('/').at(-1), meeting.title, meeting.windows]);
  assert.deepEqual(listed, [
    ['2031.03.11 09.00 - Bob and the budget', 'Bob and the budget', ['Meeting compact view | Bob and the budget']],
    ['2031.03.10 09.00 - Meeting', 'Meeting', []],
  ]);
  assert.deepEqual((await made.files.list(`${made.root}/notes`)).map(({ name }) => name).sort(), ['2031.03.10 09.00 - Meeting', '2031.03.11 09.00 - Bob and the budget']);
  assert.match(await made.textOf(`${made.root}/notes/2031.03.10 09.00 - Meeting/Transcript.md`), /^# Meeting\n/);
  assert.equal(await made.files.info(alone), null);
});
