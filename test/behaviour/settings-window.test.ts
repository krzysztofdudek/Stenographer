import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { openWorld, said } from '../../sim/world.ts';
import { statusState } from '../../src/meetings/screens/meetings.state.ts';
import { changeSettings, changeOf } from '../../src/shared/domain/settings.ts';
import asks from '../messages/asks.json' with { type: 'json' };
import page from '../messages/page.json' with { type: 'json' };
import examples from '../messages/settings.json' with { type: 'json' };

for (const one of examples.changes)
  test(`a change of settings: ${one.name}`, () => {
    const made = changeSettings(one.text, changeOf(one.change)!);
    if (made.state === 'wrong') assert.equal(made.key, one.refused);
    else assert.deepEqual(JSON.parse(made.text), one.file);
  });

for (const one of page.cases.filter(({ path }) => path === '/api/status'))
  test(`the state of the app: ${one.name}`, () => {
    const { running, asks, ...status } = one.answer as { running: boolean; asks: boolean; updated?: string };
    const now = new Date(Date.parse(status.updated ?? '2031-03-10T09:00:00.000Z') + (running ? 0 : 5 * 60_000)).toISOString();
    assert.deepEqual(statusState({ status: status.updated ? { ...status, updated: status.updated } : null, now, asks }), one.answer);
  });

test('what is none of the four changes is no change', () => {
  for (const one of [null, 'languages', {}, { you: 'Bob' }, { languages: 'en' }, { languages: ['en'], remove: 'Work' }, { folder: { area: 'Work' } }, { add: { name: 'Home' } }]) assert.equal(changeOf(one), null);
});

const config = { you: 'Alice', mine: { kept: 1 }, areas: [{ name: 'Work', colour: 'red', folder: '~/notes' }, { name: 'Private', learnVoices: false }], callPrograms: [] };

async function world(t: TestContext, given: unknown = config) {
  const made = await openWorld({ config: given });
  t.after(made.close);
  await made.files.makeFolder(`${made.root}/notes`);
  const file = `${made.root}/config/config.json`;
  const shown = () => made.app.screens.settings();
  const change = async (asked: unknown) => made.app.changeSetting((await shown()).version, asked);
  return { ...made, file, shown, change, written: async () => JSON.parse(await made.textOf(file)) };
}

const refusal = (result: unknown) => (result as { refused?: string }).refused;

test('the window writes only what was changed, and a key nobody knows stays', async (t) => {
  const made = await world(t);
  const before = await made.shown();
  assert.deepEqual(before.languages.map((one) => [one.code, one.name, one.on]), [['pl', 'Polish', true], ['en', 'English', true], ['ru', 'Russian', true], ['es', 'Spanish', true]]);
  const after = await made.change({ languages: ['de', 'en'] });
  assert.ok('languages' in after);
  assert.deepEqual(after.languages.at(-1), { code: 'de', name: 'de', on: true });
  assert.notEqual(after.version, before.version);
  assert.deepEqual(await made.written(), { ...config, languages: ['de', 'en'] });
});

test('a folder has to exist, an empty one means no copies, and only a whole path is one', async (t) => {
  const made = await world(t);
  for (const folder of ['~/notse', 'notes', '~alice']) assert.equal(refusal(await made.change({ folder: { area: 'Work', folder } })), `There is no folder ${folder}.`);
  assert.equal(refusal(await made.change({ add: { name: 'Home', folder: '~/notse', learnVoices: true } })), 'There is no folder ~/notse.');
  assert.deepEqual(await made.written(), config);
  await made.change({ folder: { area: 'Work', folder: '' } });
  assert.equal((await made.written()).areas[0].folder, null);
  await made.change({ folder: { area: 'Private', folder: ' ~/notes ' } });
  assert.equal((await made.written()).areas[1].folder, '~/notes');
});

test('the last language and a second area of one folder are refused', async (t) => {
  const made = await world(t);
  assert.equal(refusal(await made.change({ languages: [] })), 'the last language cannot be taken out');
  assert.equal(refusal(await made.change({ add: { name: 'Work', folder: null, learnVoices: true } })), 'there is an area Work already');
  assert.equal(refusal(await made.change({ add: { name: 'work', folder: null, learnVoices: true } })), 'there is an area Work already');
  assert.ok(refusal(await made.change({ add: { name: 'a/b', folder: null, learnVoices: true } })));
  assert.equal(refusal(await made.change({ remove: 'Home' })), 'there is no area Home');
  assert.deepEqual(await made.written(), config);
});

test('the last area and one a call program names cannot be taken out', async (t) => {
  const one = await world(t, { areas: [{ name: 'Work' }], callPrograms: [] });
  assert.equal(refusal(await one.change({ remove: 'Work' })), 'Work cannot be taken out: it is the last area');
  const named = await world(t, { areas: [{ name: 'Work' }, { name: 'Private' }] });
  assert.equal((await named.shown()).areas[0]!.takenBy, 'Microsoft Teams records into it');
  assert.equal(refusal(await named.change({ remove: 'Work' })), 'Work cannot be taken out: Microsoft Teams records into it');
});

test('an area is not taken out while it holds a meeting, even one that cannot be read', async (t) => {
  const made = await world(t);
  const folder = await made.record({ area: 'Private', tracks: { app: [said('Bob', 1)] } });
  assert.equal((await made.shown()).areas[1]!.takenBy, 'it has meetings');
  assert.equal(refusal(await made.change({ remove: 'Private' })), 'Private cannot be taken out: it has meetings');
  await made.files.write(`${folder}/meeting.json`, '{');
  assert.equal(refusal(await made.change({ remove: 'Private' })), 'Private cannot be taken out: it has meetings');
});

test('after its last meeting has gone an area can be taken out, and then leaves the list on the left', async (t) => {
  const made = await world(t);
  const listed = async () => {
    const read = await made.app.screens.areas();
    return 'areas' in read ? read.areas.map(({ name }) => name) : read;
  };
  const folder = await made.record({ area: 'Home', tracks: { app: [said('Bob', 1)] } });
  assert.deepEqual(await listed(), ['Work', 'Private', 'Home']);
  assert.equal(await made.app.meetings.move(folder, 'Private'), 'moved');
  assert.deepEqual(await listed(), ['Work', 'Private']);
  const moved = folder.replace('/Home/', '/Private/');
  await made.files.write(`${moved}/meeting.json`, JSON.stringify({ ...await made.meetingAt(moved), status: 'failed' }));
  assert.equal(await made.app.meetings.delete(moved), 'deleted');
  await made.change({ remove: 'Private' });
  assert.deepEqual((await made.written()).areas.map((one: { name: string }) => one.name), ['Work']);
  assert.deepEqual(await listed(), ['Work']);
});

test('a file saved in an editor after the window read it is not written over', async (t) => {
  const made = await world(t);
  const { version } = await made.shown();
  const edited = JSON.stringify({ ...config, you: 'Carol' });
  await made.files.write(made.file, edited);
  const result = await made.app.changeSetting(version, { languages: ['en'] });
  assert.ok('changed' in result);
  assert.equal(result.changed, 'config.json was changed elsewhere. This is how it stands now.');
  assert.equal(result.now.version, (await made.shown()).version);
  assert.equal(await made.textOf(made.file), edited);
});

test('an edit between reading and saving is not written over', async (t) => {
  const made = await world(t);
  const edited = JSON.stringify({ ...config, you: 'Carol' });
  const lock = made.files.lock;
  made.files.lock = async (who) => {
    await made.files.write(made.file, edited);
    return lock(who);
  };
  const result = await made.change({ languages: ['en'] });
  assert.ok('changed' in result);
  assert.equal(await made.textOf(made.file), edited);
});

test('a wrong file is told, offers no setting, and is left as it is; the list of names can still be changed', async (t) => {
  const made = await world(t);
  await made.files.write(made.file, '{"areas": [');
  const shown = await made.shown();
  assert.deepEqual([shown.wrong, shown.languages, shown.areas], ['config.json cannot be read', [], []]);
  assert.equal(refusal(await made.change({ languages: ['en'] })), 'config.json cannot be read');
  assert.equal(await made.textOf(made.file), '{"areas": [');
  const saved = await made.app.saveNames(shown.glossary.version, '# Names.\nStenographer\n');
  assert.ok('glossary' in saved);
  assert.equal(saved.glossary.text, '# Names.\nStenographer\n');
});

test('the list of names keeps its comments, and is not written over an edit', async (t) => {
  const made = await world(t);
  const file = `${made.root}/config/glossary.txt`;
  const { glossary } = await made.shown();
  assert.equal(glossary.text, '');
  await made.app.saveNames(glossary.version, '# Names.\nStenographer\n');
  assert.equal(await made.textOf(file), '# Names.\nStenographer\n');
  const result = await made.app.saveNames(glossary.version, 'Bob\n');
  assert.ok('changed' in result && result.changed.startsWith('glossary.txt was changed elsewhere.'));
  assert.equal(await made.textOf(file), '# Names.\nStenographer\n');
});

test('a full disk changes nothing and is told', async (t) => {
  const made = await world(t);
  made.files.diskFull(true);
  assert.equal(refusal(await made.change({ languages: ['en'] })), 'the disk is full');
});

test('config.json is opened for the person, when there is one', async (t) => {
  const made = await world(t);
  assert.equal(await made.app.meetings.openSettings(), null);
  await made.files.remove(made.file);
  assert.equal(refusal(await made.app.meetings.openSettings()), 'there is no config.json yet');
});

test('while the app does not run every ask is refused, and the state says the server is not its own', async (t) => {
  const made = await world(t);
  for (const ask of ['record', 'stop', 'setup']) assert.equal(refusal(await made.app.meetings.askApp(ask, 'Work')), "Record from the menu or the app's window.");
  assert.equal((await made.app.screens.status()).asks, false);
  assert.deepEqual(made.appRequests.asked, []);
});

test('an ask goes to the app, and its refusal comes back', async (t) => {
  const made = await world(t);
  let answer: 'done' | 'silent' | { refused: string } = 'done';
  made.appRequests.is(() => answer);
  assert.equal((await made.app.screens.status()).asks, true);
  assert.equal(await made.app.meetings.askApp('record', 'Work'), null);
  assert.deepEqual(made.appRequests.asked, [{ ask: 'record', area: 'Work' }]);
  answer = { refused: 'the sheet is open' };
  assert.equal(refusal(await made.app.meetings.askApp('setup', '')), 'the sheet is open');
  answer = 'silent';
  assert.equal(refusal(await made.app.meetings.askApp('stop', '')), (asks.cases.at(-1)!.ends as { refused: string }).refused);
  for (const [ask, area] of [['record', ''], ['delete', 'Work']]) assert.ok(refusal(await made.app.meetings.askApp(ask!, area!)));
  assert.equal(made.appRequests.asked.length, 3);
});
