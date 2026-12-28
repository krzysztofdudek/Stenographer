import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Files } from '../../../shared/ports/files.ts';
import type { Sound } from '../../ports/sound.ts';
import type { Speech } from '../../ports/speech.ts';

/** The Python that `up` made from exactly these requirements, and the speech program. Without them nothing is transcribed, and every other word of the command still works. */
export function speechCommand(folder: string, made: string) {
  const requirements = join(folder, 'requirements.txt');
  const key = existsSync(requirements) ? createHash('sha256').update(readFileSync(requirements)).digest('hex').slice(0, 16) : 'none';
  return [join(made, key, 'bin', 'python'), join(folder, 'main.py')];
}

const NEEDED = [['voice detector', 'silero_vad.onnx'], ['voice print model', 'redimnet2'], ['voice print weights', 'torch/hub/checkpoints/b6-vox2-lm.pt']];

// Whisper is shared with other programs, so it lies in Hugging Face's cache and not among our models.
const WHISPER = 'models--mlx-community--whisper-large-v3-mlx/snapshots/49e6aa286ad60c14352c404340ded53710378a11/weights.npz';

/** A folder of work is named after the process that works in it. */
export async function workFolder(work: string) {
  await mkdir(work, { recursive: true, mode: 0o700 });
  return mkdtemp(join(work, `${process.pid}-`));
}

function runs(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Another account's process is one that runs; only "no such process" says it is gone.
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

/** A clip with a relative name is a kept sample. */
export function pythonSpeech({ files, sound, models, hub, samples, work, command, path }: { files: Files; sound: Sound; models: string; hub: string; samples: string; work: string; command: string[]; path: string }): Speech {
  // The models end with this process, so that no memory stays taken when the app has ended it.
  const run = (args: string[], more: Record<string, string>) => new Promise<'ran' | { failed: string }>((resolve) => {
    const [program, ...first] = command;
    const child = spawn(program!, [...first, ...args], { detached: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, PATH: path, HF_HUB_OFFLINE: '1', STENOGRAPHER_MODELS: models, ...more } });
    const end = () => {
      try {
        process.kill(-child.pid!, 'SIGKILL');
      } catch {
        // It has ended by itself.
      }
    };
    process.once('exit', end);
    let said = '';
    child.stderr.setEncoding('utf8').on('data', (part) => { said = (said + part).slice(-4000); });
    child.once('error', (error) => resolve({ failed: `speech models: ${(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'the Python of the speech program is not there; run stenographer up' : error.message}` }));
    child.once('close', (code) => {
      process.off('exit', end);
      resolve(code === 0 ? 'ran' : { failed: `speech models: ${said.trim().split('\n').slice(-3).join(' ') || `ended with ${code}`}` });
    });
  });

  async function sweep() {
    for (const { name } of await files.list(work)) {
      const owner = Number(name.split('-')[0]);
      if (!owner || !runs(owner)) await files.remove(`${work}/${name}`);
    }
  }

  async function inWork<T>(job: (folder: string) => Promise<T>) {
    await sweep();
    const folder = await workFolder(work);
    try {
      return await job(folder);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  async function answered(folder: string, words: string[], input: unknown, more: Record<string, string>) {
    const [given, out] = [join(folder, 'given.json'), join(folder, 'out.json')];
    await writeFile(given, JSON.stringify(input));
    const ran = await run([words[0]!, given, out, ...words.slice(1)], more);
    return ran === 'ran' ? JSON.parse(await readFile(out, 'utf8')) : ran;
  }

  return {
    sweep,
    async missing(speakers) {
      const needed = speakers === 'many' ? [...NEEDED, ['speaker model', 'community-1/config.yaml']] : NEEDED;
      const out = [];
      for (const [name, file] of needed) if (!(await files.info(`${models}/${file}`))) out.push(name!);
      if (!(await files.info(`${hub}/${WHISPER}`))) out.push('Whisper model');
      return out;
    },
    track: (pieces, asked) => inWork(async (folder) => {
      const wavs = [];
      for (const [number, piece] of pieces.entries()) {
        const wav = join(folder, `piece-${number}.wav`);
        const converted = await sound.convert(piece.file, wav, piece.seconds);
        if (converted !== 'converted') return converted;
        wavs.push({ wav, at: piece.at });
      }
      return answered(folder, ['track', asked.speakers === 'one' ? '--one-speaker' : '--speakers'], wavs, { STENOGRAPHER_PROMPT: asked.glossary.join(', '), STENOGRAPHER_LANGS: asked.languages.join(',') });
    }),
    clips: (given) => inWork((folder) => answered(folder, ['clips'], given.map((one) => resolve(samples, one)), {})),
  };
}
