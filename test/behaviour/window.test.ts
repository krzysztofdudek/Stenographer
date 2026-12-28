import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { openDay } from '../../sim/day.ts';
import { idle } from '../../sim/idle.ts';
import { simulatedRecorder } from '../../sim/recorder.ts';
import { simulatedWindow } from '../../sim/window.ts';
import { seen } from '../../sim/telling.ts';
import { week } from '../../sim/worlds/week.ts';
import { fresh } from '../../sim/worlds/new.ts';

async function day(t: TestContext, description = week) {
  const made = await openDay(description);
  t.after(() => made.move('end'));
  const see = async () => String(await made.move('look', 'window'));
  const press = async (control: string) => assert.equal(await made.move('press', control), null);
  const type = async (field: string, text: string) => {
    await press(field);
    assert.equal(await made.move('type', text), null);
  };
  return { made, see, press, type };
}

test('by words alone the week goes to "Nothing worth asking", and one answer back', async (t) => {
  const { made, see, press, type } = await day(t);
  await press('Ears');
  assert.match(await see(), /Is this Bob\?\nA random check/);
  assert.equal(await made.move('key', '2'), null);
  assert.match(await see(), /Not Bob\. Who is it\?/);
  await type('/ Find or add a person…', 'Dan');
  assert.match(await see(), /This voice was Bob and is Dan now: 1 line in 1 meeting\. 2 lines lost their name\.[^]*You named this voice Bob\. Is it Dan too\?/);
  await press('1 Yes, Dan');
  assert.match(await see(), /Who is this\?\nThis voice has no name in 3 meetings\./);
  await type('/ Find or add a person…', 'Carol');
  assert.match(await see(), /This voice is Carol now: \d+ lines? in 3 meetings\./);
  await press('3 Nobody I will meet again');
  const done = await see();
  assert.match(done, /✓ A guest\.\n[^]*Nothing worth asking\nWhat is left would hardly move the numbers\. 1 line has no name:\n1 guest\n/);
  assert.doesNotMatch(done, /\[3 Nobody/);
  assert.equal(await made.move('key', 'ArrowLeft'), null);
  const back = await see();
  assert.match(back, /Taken back[^]*Who is this\?/);
  assert.doesNotMatch(back, /Nothing worth asking|← Undo/);
});

test('the settings are set in the window, and a file saved in an editor meanwhile is shown, not overwritten', async (t) => {
  const { made, see, press, type } = await day(t);
  await press('Settings');
  await press('Russian');
  assert.match(await see(), /\[ \] Russian/);
  await type('Folder of Private', '~/private');
  assert.match(await see(), /There is no folder ~\/private\./);
  await made.move('folder', '~/private');
  await press('Save Private');
  assert.match(await see(), /Private {2}~\/private {2}teaches no voices/);
  await made.move('edit', 'settings', JSON.stringify({ you: 'Alice', areas: [{ name: 'Work' }] }));
  await press('Spanish');
  assert.match(await see(), /config\.json was changed elsewhere\. This is how it stands now\./);
  assert.match(await see(), /\[x\] Russian/);
  await type('Names to be spelled right', '# names\nDan');
  await press('Save names');
  assert.match(await see(), /one in a line\n# names\nDan/);
  await made.move('edit', 'settings', 'not json');
  await press('Settings');
  const wrong = await see();
  assert.match(wrong, /cannot be read/);
  assert.doesNotMatch(wrong, /\[Add an area\]/);
  assert.match(wrong, /\[Save names\]/);
});

test('finishing the setup, recording by hand and stopping, as the app answers', async (t) => {
  const { made, see, press } = await day(t, fresh);
  assert.match(await see(), /Not set up yet: nothing is recorded\./);
  await press('Finish setting up…');
  await press('Record now');
  await press('Work');
  assert.match(await see(), /Recording by hand since \d\d:\d\d\n/);
  await press('Stop');
  assert.match(await see(), /Waiting for a call|Transcribing/);
  await made.move('call', 'begins');
  assert.match(await see(), /Recording since \d\d:\d\d, until the call ends\./);
  assert.doesNotMatch(await see(), /\[Stop\]/);
  await made.move('call', 'ends');
  await made.move('pass', '1m');
  await made.move('refuse', 'microphone');
  assert.match(await see(), /The microphone is not allowed/);
  await made.move('app', 'dies');
  await made.move('pass', '6m');
  assert.match(await see(), /The app does not run: nothing is recorded\. Run stenographer up\./);
});

test('a control is pressed by its words, and a wrong word is answered with the controls', async (t) => {
  const { made, see, press } = await day(t);
  await press('Ears');
  await press('Yes, Bob');
  await press('Undo');
  assert.match(await see(), /Taken back/);
  assert.match(String(await made.move('press', 'Nothing like this')), /^no control: Nothing like this\. The controls: .*\[?1 Yes, Bob/);
});

test('the copies in the folders of the areas are among the files', async (t) => {
  const { made, press, type } = await day(t);
  assert.match(String(await made.move('look', 'files')), /^copy ~\/notes\/2031\.03\.03 10\.00 - Planning$/m);
  await made.move('folder', '~/papers/private');
  await press('Settings');
  await type('Folder of Private', '~/papers/private');
  await made.move('pass', '1m');
  assert.match(String(await made.move('look', 'files')), /^copy ~\/papers\/private\/2031\.03\.06 10\.00 - Garden$/m);
});

test('a save in an editor answers with what the file read, so that it can be put back', async (t) => {
  const { made, see, press } = await day(t);
  const was = String(await made.move('edit', 'settings', '{oops'));
  assert.match(was, /^before, it read:\n\{/);
  await press('Settings');
  assert.match(await see(), /config\.json cannot be read/);
  await made.move('edit', 'settings', was.slice(was.indexOf('\n') + 1));
  await press('Meetings');
  await press('Settings');
  assert.doesNotMatch(await see(), /cannot be read/);
  await press('Open config.json');
  assert.deepEqual(made.opened, [`${made.root}/config/config.json`]);
});

test('a meeting moved to an area that teaches nothing takes its names back from the others at once', async (t) => {
  const { made } = await day(t);
  assert.equal(await made.app.meetings.move(`${made.data}/meetings/Work/2031.03.03 10.00 - Planning`, 'Private'), 'moved');
  assert.equal(await made.app.meetings.relabelAll(), 0);
});

test('an answer says why nothing is recorded', async (t) => {
  const { made } = await day(t);
  const state = async () => (await seen(made)).state;
  await made.move('choose', 'Pause until I resume');
  assert.equal(await state(), 'Not recording: paused until you resume');
  await made.move('choose', 'Resume');
  await made.move('refuse', 'microphone');
  await made.move('pass', '2s');
  assert.equal(await state(), 'Not recording: the microphone is not allowed');
});

test('the setup turned down leaves nothing set up, and agreed to it records', async (t) => {
  const { made } = await day(t, fresh);
  await made.move('choose', 'Finish setting up…', 'Not now');
  assert.equal((await seen(made)).state, 'Not set up yet: nothing is recorded');
  assert.match(String(await made.move('choose', 'Finish setting up…', 'Later')), /no button Later: I understand, continue \| Not now/);
  await made.move('choose', 'Finish setting up…');
  assert.equal((await seen(made)).state, 'Not recording');
});

test('a move is answered only when the app has done what it asked for', async (t) => {
  let done = false;
  const made = await openDay(week, { sides: async (world) => {
    const recorder = Object.create(simulatedRecorder(world, {}), { askAgain: { value: () => ({ then: (go: () => void) => { done = true; go(); } }) } });
    return { recorder, window: simulatedWindow(world) };
  } });
  t.after(() => made.move('end'));
  await made.move('speech', 'works');
  assert.ok(done);
});

test('a day nobody moves in ends, and one somebody moves in does not yet', async () => {
  let moves = 0;
  let hours = 0;
  await idle(3_600_000, () => moves, async () => {
    if (++hours < 3) moves++;
  });
  assert.equal(hours, 3);
});
