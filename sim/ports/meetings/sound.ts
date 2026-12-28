import type { Files } from '../../../src/shared/ports/files.ts';
import type { Sound } from '../../../src/meetings/ports/sound.ts';

export type Sentence = { who: string; start: number; end: number; text: string; lang?: string; unclear?: boolean; split?: string; soundsLike?: string };
/** What a made-up recording holds. */
export type Made = { seconds: number; sentences: Sentence[] };

export const madeSound = (made: Made) => new TextEncoder().encode(JSON.stringify(made));

export async function heardIn(files: Files, file: string): Promise<Made | null> {
  const bytes = await files.read(file);
  if (bytes === null) return null;
  try {
    const made = JSON.parse(new TextDecoder().decode(bytes));
    return Array.isArray(made?.sentences) ? made : null;
  } catch {
    // Not a made-up recording: no sound that can be read.
    return null;
  }
}

/** The first `seconds` of a made-up recording. */
export const firstOf = ({ seconds: all, sentences }: Made, seconds = Infinity): Made => ({
  seconds: Math.min(all, seconds),
  sentences: sentences.filter((one) => one.start < seconds).map((one) => ({ ...one, end: Math.min(one.end, seconds) })),
});

export function simulatedSound(files: Files): Sound {
  return {
    seconds: async (file) => (await heardIn(files, file))?.seconds ?? null,
    async convert(input, output, seconds) {
      const made = await heardIn(files, input);
      if (!made) return { failed: `${input} holds no sound` };
      return (await files.write(output, madeSound(firstOf(made, seconds)))) === 'written' ? 'converted' : { failed: 'the disk is full' };
    },
    async cut(pieces, start, end) {
      const sentences: Sentence[] = [];
      let found = false;
      for (const piece of pieces) {
        const made = await heardIn(files, piece.file);
        if (!made) continue;
        found = true;
        sentences.push(...made.sentences.filter((one) => one.start + piece.at < end && one.end + piece.at > start));
      }
      return found ? { wav: madeSound({ seconds: end - start, sentences }) } : 'no-sound';
    },
  };
}
