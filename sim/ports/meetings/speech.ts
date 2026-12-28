import { VOICE_MODEL } from '../../../src/shared/domain/voice.ts';
import type { Files } from '../../../src/shared/ports/files.ts';
import type { Heard, Speech } from '../../../src/meetings/ports/speech.ts';
import type { Pace } from '../../pace.ts';
import { firstOf, heardIn } from './sound.ts';

/** The same name always sounds the same, and two names hardly alike. */
export function voiceOf(name: string) {
  let state = [...name].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 2147483647, 7) || 1;
  const vector = Array.from({ length: 64 }, () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647 - 0.5;
  });
  const length = Math.hypot(...vector);
  return vector.map((x) => x / length);
}

export function simulatedSpeech({ files, pace, samples, work }: { files: Files; pace: Pace; samples: string; work: string }) {
  let missing: string[] = [];
  let fails: string | null = null;
  const port: Speech = {
    sweep: () => files.remove(work),
    missing: async (speakers) => missing.filter((name) => speakers === 'many' || name !== 'speaker model'),
    async track(pieces, asked) {
      await pace.take('speech');
      if (fails) return { failed: fails };
      const who: string[] = [];
      const utterances: Heard[] = [];
      let seconds = 0;
      // The speaker split may hand a sentence to another voice; its own print still says whose it is.
      const voiceFor = new Map<string, string>();
      const turns: Record<string, number[]> = {};
      for (const piece of pieces) {
        const whole = await heardIn(files, piece.file);
        if (!whole) return { failed: `speech models: ${piece.file} holds no sound` };
        const made = firstOf(whole, piece.seconds);
        seconds = Math.max(seconds, piece.at + made.seconds);
        for (const one of made.sentences) {
          const group = asked.speakers === 'one' ? '' : one.split ?? one.who;
          if (!who.includes(group)) who.push(group);
          if (!voiceFor.has(group)) voiceFor.set(group, one.soundsLike ?? one.who);
          turns[(piece.at + one.start).toFixed(2)] = voiceOf(one.soundsLike ?? one.who);
          utterances.push({ start: piece.at + one.start, end: piece.at + one.end, speaker: who.indexOf(group), lang: one.lang ?? 'en', text: one.text, ...(one.unclear ? { unclear: true } : {}) });
        }
      }
      const voices = Object.fromEntries(who.map((name, number) => [String(number), { model: VOICE_MODEL, seconds: 60, embedding: voiceOf(voiceFor.get(name)!) }]));
      return { seconds, utterances, voices, ...(asked.speakers === 'many' ? { turns: { model: VOICE_MODEL, prints: turns } } : {}) };
    },
    async clips(names) {
      if (fails) return { failed: fails };
      const embeddings = [];
      for (const name of names) {
        const made = await heardIn(files, name.startsWith('/') ? name : `${samples}/${name}`);
        if (!made) return { failed: `speech models: ${name} holds no sound` };
        embeddings.push(voiceOf(made.sentences[0]?.who ?? ''));
      }
      return { model: VOICE_MODEL, embeddings };
    },
  };
  return {
    ...port,
    lacks(names: string[]) { missing = names; },
    failsWith(why: string | null) { fails = why; },
  };
}
