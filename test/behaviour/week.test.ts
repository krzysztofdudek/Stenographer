import assert from 'node:assert/strict';
import test from 'node:test';
import { openDay } from '../../sim/day.ts';
import { week } from '../../sim/worlds/week.ts';

test('the week is there, with a voice nobody has named, one named wrongly by itself, and an area that teaches none', async (t) => {
  const made = await openDay(week);
  t.after(() => made.move('end'));
  await made.move('pass', '1d');
  assert.equal(String(await made.move('look', 'files')).match(/^done Work\//gm)?.length, 4);
  const speakers = async (title: string) => made.speakers((await made.app.meetings.all()).find(({ meeting }) => meeting.title === title)!.folder);
  assert.deepEqual(await speakers('Retro'), ['Alice', 'Bob', 'Speaker 1']);
  assert.deepEqual(await speakers('Review'), ['Alice', 'Speaker 1', 'Speaker 1', 'Speaker 1']);
  assert.deepEqual(Object.keys((await made.library()).people), ['Bob']);
  assert.match(String(await made.move('look', 'window')), /Retro \(done\)/);
});
