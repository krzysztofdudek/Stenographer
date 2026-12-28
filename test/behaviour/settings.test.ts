import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, said } from '../../sim/world.ts';
import { readSettings } from '../../src/shared/domain/settings.ts';
import examples from '../messages/settings.json' with { type: 'json' };

const textOf = (one: { config?: unknown; text?: string }) => one.text ?? (one.config === null ? null : JSON.stringify(one.config));

for (const one of examples.right)
  test(`settings: ${one.name}`, () => {
    assert.deepEqual(readSettings(textOf(one)), { state: 'right', settings: one.settings });
  });

for (const one of examples.wrong)
  test(`settings are wrong: ${one.name}`, () => {
    const read = readSettings(textOf(one));
    assert.equal(read.state === 'wrong' ? read.key : read.state, one.key);
  });

for (const one of examples.gone)
  test(`settings: ${one.name}`, async (t) => {
    const made = await openWorld({ config: null });
    t.after(made.close);
    for (const file of one.there) await made.files.write(`${made.root}/${file}`, '{}');
    const read = await made.settings.read();
    assert.equal(read.state === 'wrong' ? read.key : 'defaults', one.read === 'wrong' ? one.key : 'defaults');
  });

test('a settings file gone after meetings takes no copy away and renames nobody', async (t) => {
  const made = await openWorld({ config: { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }] } });
  t.after(made.close);
  const folder = await made.meeting({ tracks: { mic: [said('Alice', 1)], app: [said('Bob', 5)] } });
  await made.files.remove(`${made.root}/config/config.json`);
  assert.ok('refused' in (await made.app.tidy()));
  assert.ok('refused' in (await made.app.changeSetting('none', { languages: ['en'] })), 'nothing is written over a file that is gone');
  const { copy } = await made.meetingAt(folder);
  assert.match(await made.textOf(`${copy}/Transcript.md`), /\*\*00:00:01 Alice:/);
});
