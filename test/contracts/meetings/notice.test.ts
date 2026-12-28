import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import { scriptNotice } from '../../../src/meetings/adapters/notice/osascript.ts';
import type { Notice } from '../../../src/meetings/ports/notice.ts';
import { simulatedNotice } from '../../../sim/ports/meetings/notice.ts';
import { scratch, standIn } from '../../driver/stand-in.ts';

function contract(side: string, make: (t: TestContext, works: boolean) => Notice) {
  test(`${side} notice: shown, or not, and never a failure`, async (t) => {
    assert.equal(await make(t, true).show('Ready: Sprint review'), 'shown');
    assert.equal(await make(t, false).show('Ready: Sprint review'), 'not-shown');
  });
}

contract('simulated', (_, works) => {
  const made = simulatedNotice();
  made.turnedOff(!works);
  return made;
});
contract('real', (t, works) => scriptNotice({ program: standIn(scratch((cleanup) => t.after(cleanup)), 'osascript', `exit ${works ? 0 : 1}`) }));

test('real notice: the words are handed to the script as one text', async (t) => {
  const folder = scratch((cleanup) => t.after(cleanup));
  await scriptNotice({ program: standIn(folder, 'osascript', `echo "$*" >> '${folder}/said'`) }).show('Ready: "Sprint"');
  assert.equal(readFileSync(`${folder}/said`, 'utf8'), '-e display notification "Ready: \\"Sprint\\"" with title "Stenographer"\n');
});

test('real notice: a script that cannot even be started is a notification not shown', async (t) => {
  const file = standIn(scratch((cleanup) => t.after(cleanup)), 'osascript', 'exit 0');
  // Node throws this at once, as it does when the system refuses to start a program, and does not hand it to the callback.
  assert.equal(await scriptNotice({ program: `${file}/beneath-a-file` }).show('Ready: Sprint review'), 'not-shown');
});
