import type { MeetingPrints } from '../../shared/domain/voice.ts';
import type { Answer, SampleStore } from '../ports/sample-store.ts';
import type { Library, VoiceStore } from '../ports/voice-store.ts';

// A run through all meetings reads prints and answers once, and again only when changed.
export function reading({ store, samples }: { store: VoiceStore; samples: SampleStore }) {
  let voices: { version: string; library: Promise<Library>; prints: Map<string, Promise<MeetingPrints>> } | null = null;
  let answered: { version: string; answers: Promise<Answer[]> } | null = null;
  async function current() {
    const version = await store.version();
    if (voices?.version !== version) voices = { version, library: store.library(), prints: new Map() };
    return voices;
  }
  return {
    /** The library and a meeting's prints as of one look. */
    async voicesNow(meeting: string) {
      const now = await current();
      const prints = now.prints.get(meeting) ?? store.prints(meeting);
      now.prints.set(meeting, prints);
      return { library: structuredClone(await now.library), prints: await prints };
    },
    async libraryNow() {
      return structuredClone(await (await current()).library);
    },
    async printsNow(meeting: string) {
      const now = await current();
      const known = now.prints.get(meeting) ?? store.prints(meeting);
      now.prints.set(meeting, known);
      return known;
    },
    async answersNow() {
      const version = await samples.version();
      if (answered?.version !== version) answered = { version, answers: samples.answers() };
      return answered.answers;
    },
    /** After a write of ours, which a version may not show within the same instant. */
    forgetRead() {
      voices = null;
      answered = null;
    },
  };
}
