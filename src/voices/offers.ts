import type { Answer, SampleStore } from './ports/sample-store.ts';
import type { Library, VoiceStore } from './ports/voice-store.ts';
import { reading } from './use-cases/reading.ts';

export type { Answer, Library };
export { aboutVoice, answersAbout, keptFrom, localVoice } from './domain/answers.ts';
export { alike } from './domain/recognise.ts';
export { closest, speakersOfEach, namesOf, recognise, type Naming, type People } from './domain/recognise.ts';
export { dropMeeting, dropMeetingOf, forgetIn, peopleOf, personPrint, placeShare, renameIn, unit, type Share } from './domain/library.ts';

/** All that other areas do with prints, shares, answers and samples. */
export function voicesOf({ store, samples }: { store: VoiceStore; samples: SampleStore }) {
  return { ...store, ...samples, ...reading({ store, samples }), version: store.version, samplesVersion: samples.version };
}

export type Voices = ReturnType<typeof voicesOf>;
