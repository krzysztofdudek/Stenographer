import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import { ffmpegSound } from '../../../src/meetings/adapters/sound/ffmpeg.ts';
import type { Sound } from '../../../src/meetings/ports/sound.ts';
import { diskFiles } from '../../../src/shared/adapters/files/disk.ts';
import { madeSound, simulatedSound } from '../../../sim/ports/meetings/sound.ts';
import { simulatedClock } from '../../../sim/ports/shared/clock.ts';
import { scratch } from '../../driver/stand-in.ts';

// Two seconds of silence, 16 kHz mono.
function silence() {
  const data = 64_000;
  const wav = Buffer.alloc(44 + data);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + data, 4);
  wav.write('WAVEfmt ', 8);
  [[16, 16], [20, 1], [22, 1], [32, 2], [34, 16]].forEach(([at, value]) => (at === 16 ? wav.writeUInt32LE(value!, at) : wav.writeUInt16LE(value!, at!)));
  wav.writeUInt32LE(16_000, 24);
  wav.writeUInt32LE(32_000, 28);
  wav.write('data', 36);
  wav.writeUInt32LE(data, 40);
  return wav;
}

function contract(side: string, make: (folder: string) => Sound, recording: Uint8Array) {
  test(`${side} sound: length, a converted copy and a cut`, async (t: TestContext) => {
    const folder = scratch((cleanup) => t.after(cleanup));
    const file = `${folder}/a.wav`;
    writeFileSync(file, recording);
    writeFileSync(`${folder}/junk`, 'no sound here');
    const sound = make(folder);
    assert.equal(await sound.seconds(file), 2);
    assert.equal(await sound.seconds(`${folder}/junk`), null);
    assert.equal(await sound.convert(file, `${folder}/b.wav`, 1), 'converted');
    const first = readFileSync(`${folder}/b.wav`).length;
    // A second of 16 kHz mono is 32 kB; the made-up one is only smaller than the whole.
    assert.ok(first && first < recording.length, `${first} of ${recording.length}`);
    assert.equal(typeof (await sound.convert(`${folder}/junk`, `${folder}/c.wav`)), 'object');
    // The second piece begins a moment after the line does, and the first has ended long before.
    const later = `${folder}/later.wav`;
    writeFileSync(later, recording);
    const cut = await sound.cut([{ file, at: 0 }, { file: later, at: 10 }], 9.99, 12);
    assert.ok(typeof cut === 'object' && 'wav' in cut && cut.wav.length > 80, JSON.stringify(cut).slice(0, 80));
    assert.equal(await sound.cut([{ file: `${folder}/gone`, at: 0 }], 0, 1), 'no-sound');
  });
}

contract('simulated', (folder) => simulatedSound(diskFiles({ lockFile: `${folder}/lock`, clock: simulatedClock(), processes: { own: 1, startOf: async () => 'now' } })), madeSound({ seconds: 2, sentences: [{ who: 'Bob', start: 1.5, end: 2, text: 'Later than the first second.' }] }));
contract('real', (folder) => ffmpegSound({ path: `${process.env.PATH}:/opt/homebrew/bin:/usr/local/bin`, work: `${folder}/work` }), silence());
