import { execFile } from 'node:child_process';
import { readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Sound } from '../../ports/sound.ts';
import { workFolder } from '../speech/python.ts';

export function ffmpegSound({ path, work }: { path: string; work: string }): Sound {
  const run = (program: string, args: string[]) => new Promise<{ out: string } | { failed: string }>((resolve) => {
    execFile(program, args, { env: { ...process.env, PATH: path }, maxBuffer: 1 << 24 }, (error, stdout, stderr) => {
      resolve(error ? { failed: `${program}: ${(stderr || error.message).trim().split('\n').pop()}` } : { out: stdout });
    });
  });
  const mono = ['-ac', '1', '-ar', '16000', '-f', 'wav'];
  const there = (file: string) => stat(file).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });

  return {
    async seconds(file) {
      const ran = await run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type:format=duration', '-of', 'default=nw=1', file]);
      if ('failed' in ran || !ran.out.includes('codec_type=audio')) return null;
      const seconds = Number(/duration=([\d.]+)/.exec(ran.out)?.[1]);
      return Number.isFinite(seconds) ? seconds : null;
    },
    async convert(input, output, seconds) {
      const ran = await run('ffmpeg', ['-v', 'error', '-y', '-i', input, '-vn', ...(seconds === undefined ? [] : ['-t', seconds.toFixed(3)]), ...mono, output]);
      return 'failed' in ran ? ran : 'converted';
    },
    async cut(pieces, start, end) {
      const found = [];
      for (const piece of pieces) if (await there(piece.file)) found.push(piece);
      if (!found.length) return 'no-sound';
      const piece = found.toSorted((a, b) => b.at - a.at).find(({ at }) => at <= start) ?? found[0]!;
      const folder = await workFolder(work);
      try {
        const out = join(folder, 'cut.wav');
        const ran = await run('ffmpeg', ['-v', 'error', '-y', '-ss', Math.max(0, start - piece.at - 0.1).toFixed(2), '-t', (end - start + 0.2).toFixed(2), '-i', piece.file, ...mono, out]);
        return 'failed' in ran ? ran : { wav: new Uint8Array(await readFile(out)) };
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
  };
}
