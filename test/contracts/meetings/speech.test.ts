import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import { pythonSpeech } from '../../../src/meetings/adapters/speech/python.ts';
import type { Speech } from '../../../src/meetings/ports/speech.ts';
import { diskFiles } from '../../../src/shared/adapters/files/disk.ts';
import { makePace } from '../../../sim/pace.ts';
import { madeSound, simulatedSound } from '../../../sim/ports/meetings/sound.ts';
import { simulatedSpeech } from '../../../sim/ports/meetings/speech.ts';
import { simulatedClock } from '../../../sim/ports/shared/clock.ts';
import { scratch, standIn } from '../../driver/stand-in.ts';
import examples from '../../messages/speech.json' with { type: 'json' };

const several = examples.track[1]!.out;
const filesIn = (folder: string) => diskFiles({ lockFile: `${folder}/lock`, clock: simulatedClock(), processes: { own: 1, startOf: async () => 'now' } });
const asked = { speakers: 'many' as const, glossary: ['Sprint', 'Alice', 'Bob'], languages: ['pl', 'en', 'ru', 'es'] };

function prepare(t: TestContext) {
  const folder = scratch((cleanup) => t.after(cleanup));
  mkdirSync(`${folder}/samples`);
  const sentences = [{ who: 'Bob', start: 2, end: 5, text: 'Good morning.' }, { who: 'Carol', start: 15, end: 18, text: 'Hello.' }];
  writeFileSync(`${folder}/a.wav`, madeSound({ seconds: 30, sentences }));
  writeFileSync(`${folder}/samples/1.wav`, madeSound({ seconds: 3, sentences }));
  return folder;
}

// The models' stand-in gives the answers of the agreement and notes how it was asked.
function standing(folder: string) {
  writeFileSync(`${folder}/track.json`, JSON.stringify(several));
  writeFileSync(`${folder}/clips.json`, JSON.stringify(examples.clips[0]!.out));
  return standIn(folder, 'speech', `echo "$* | $HF_HUB_OFFLINE $STENOGRAPHER_MODELS $STENOGRAPHER_PROMPT $STENOGRAPHER_LANGS" >> '${folder}/said'
cp '${folder}/'"$1".json "$3"`);
}
const real = (folder: string) => pythonSpeech({ files: filesIn(folder), sound: simulatedSound(filesIn(folder)), models: `${folder}/models`, hub: `${folder}/hub`, samples: `${folder}/samples`, work: `${folder}/work`, command: [standing(folder)], path: '/usr/bin:/bin' });

function contract(side: string, make: (folder: string) => Speech) {
  test(`${side} speech: what is heard in a recording and in samples`, async (t) => {
    const folder = prepare(t);
    const speech = make(folder);
    const heard = await speech.track([{ file: `${folder}/a.wav`, at: 0 }], asked);
    assert.ok(!('failed' in heard));
    assert.deepEqual(heard.utterances.map(({ start, end, speaker }) => [start, end, speaker]), [[2, 5, 0], [15, 18, 1]]);
    assert.equal(heard.voices['0']!.model, several.voices['0']!.model);
    writeFileSync(`${folder}/samples/empty.wav`, '');
    const clips = await speech.clips(['1.wav', `${folder}/samples/1.wav`, 'empty.wav']);
    assert.ok(!('failed' in clips), JSON.stringify(clips));
    assert.deepEqual(clips.embeddings.map((one) => one !== null), [true, true, false]);
    assert.ok('failed' in (await speech.track([{ file: `${folder}/none.wav`, at: 0 }], asked)));
    // 999999999 is above every number a process can have.
    mkdirSync(`${folder}/work/999999999-cut-off`, { recursive: true });
    writeFileSync(`${folder}/work/999999999-cut-off/piece-0.wav`, 'the sound of a meeting');
    await speech.sweep();
    assert.ok(!existsSync(`${folder}/work/999999999-cut-off`), 'what a cut-off transcription left is gone');
  });
}

contract('simulated', (folder) => simulatedSpeech({ files: filesIn(folder), pace: makePace({}, 0), samples: `${folder}/samples`, work: `${folder}/work` }));
contract('real', real);

test('real speech: the words and the settings of the agreement reach the program', async (t) => {
  const folder = prepare(t);
  mkdirSync(`${folder}/work/${process.pid}-busy`, { recursive: true });
  await real(folder).track([{ file: `${folder}/a.wav`, at: 0 }], asked);
  await real(folder).sweep();
  assert.deepEqual(readdirSync(`${folder}/work`), [`${process.pid}-busy`], 'a running process keeps its work, and a transcription leaves none');
  const [words, environment] = readFileSync(`${folder}/said`, 'utf8').trim().split(' | ');
  assert.match(words!, /^track \S+ \S+ --speakers$/);
  assert.equal(environment, `1 ${folder}/models Sprint, Alice, Bob pl,en,ru,es`);
});

test('real speech: the models that are not there are named', async (t) => {
  const speech = real(prepare(t));
  assert.deepEqual(await speech.missing('one'), ['voice detector', 'voice print model', 'voice print weights', 'Whisper model']);
  assert.ok((await speech.missing('many')).includes('speaker model'));
});

test('real speech: a Whisper download that was cut off is not the model', async (t) => {
  const folder = prepare(t);
  const hub = `${folder}/hub/models--mlx-community--whisper-large-v3-mlx/snapshots/49e6aa286ad60c14352c404340ded53710378a11`;
  mkdirSync(hub, { recursive: true });
  assert.ok((await real(folder).missing('one')).includes('Whisper model'));
  writeFileSync(`${hub}/weights.npz`, 'made-up');
  assert.ok(!(await real(folder).missing('one')).includes('Whisper model'));
});
