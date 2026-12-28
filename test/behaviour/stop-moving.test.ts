import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { meetingsOnDisk } from '../../sim/checks.ts';
import { openWorld, said } from '../../sim/world.ts';

async function world(t: TestContext) {
  const made = await openWorld({ config: { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }, { name: 'Other', folder: '~/other' }] } });
  t.after(made.close);
  return made;
}

test('a move stopped at any write is finished by tidy, with the copy where the meeting is', async (t) => {
  const made = await world(t);
  await made.meeting({ tracks: { app: [said('Bob', 1, 'Kept.')] } });
  for (let write = 1, area = 'Other'; ; write++, area = area === 'Other' ? 'Work' : 'Other') {
    const [before] = await meetingsOnDisk(made);
    made.files.killAtWrite(write);
    await made.app.meetings.move(before!.folder, area).catch(() => {});
    const died = made.files.revive();
    await made.app.tidy();
    const [after] = await meetingsOnDisk(made);
    const meeting = await made.meetingAt(after!.folder);
    assert.ok(after!.folder.includes(`/meetings/${area}/`), `write ${write}`);
    assert.equal(meeting.area, area, `write ${write}`);
    assert.ok(meeting.copy.includes(area === 'Work' ? '/notes/' : '/other/'), `write ${write}: ${meeting.copy}`);
    assert.ok((await made.textOf(`${meeting.copy}/Transcript.md`)).includes('Kept.'), `write ${write}`);
    const paths = async (at: string): Promise<string[]> => (await Promise.all((await made.files.list(at)).map(async ({ name, kind }) => (kind === "folder" ? paths(`${at}/${name}`) : [`${at}/${name}`])))).flat();
    assert.deepEqual([...await paths(`${made.root}/notes`), ...await paths(`${made.root}/other`)].map((one) => one.slice(made.root.length)).filter((one) => !one.startsWith(meeting.copy.slice(made.root.length))), [], `write ${write}: another copy, beside ${meeting.copy}`);
    if (!died) break;
  }
});

test('forgetting stopped at any write is finished by tidy or was not begun', async (t) => {
  const made = await world(t);
  const folder = await made.meeting({ tracks: { app: [said('Bob', 1)] } });
  await made.app.meetings.nameSpeaker(folder, 'Speaker 1', 'Bob');
  for (let write = 1; ; write++) {
    made.files.killAtWrite(write);
    await made.app.people.forget('Bob').catch(() => {});
    const died = made.files.revive();
    await made.app.tidy();
    const [name] = await made.speakers(folder);
    assert.equal('Bob' in (await made.library()).people, name === 'Bob', `write ${write}`);
    assert.equal((await made.meetingAt(folder)).manual['app:0'] ?? 'Speaker 1', name, `write ${write}`);
    if (!died) break;
    if (name !== 'Bob') break;
  }
});
