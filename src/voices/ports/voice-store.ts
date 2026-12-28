import type { MeetingPrints, VoicePrint } from '../../shared/domain/voice.ts';
import type { Answer } from './sample-store.ts';

export type Share = { meeting: string; voice: string; print: VoicePrint };
export type Change = { kind: 'rename'; from: string; to: string } | { kind: 'forget'; name: string };
/** The one answer that can be taken back. `effect` is null until the pass has ended, and stays so when a stop cut it. */
export type Last = {
  key: string;
  at: string;
  meeting: string;
  voice: string;
  asks: 'who' | 'check' | 'too';
  guess: string;
  label: string;
  about: 'voice' | 'line';
  before: { answer: Answer | null; manual: string | null; absent: boolean; share: { name: string; share: Share } | null };
  effect: { meetings: number; given: number; named: number; renamed: number; lost: number } | null;
};
/** What a stop may have left half done. At most one answer or undo stands among them. */
export type Pending = Change | { kind: 'answer'; answer: Answer } | { kind: 'undo'; of: Last };
export type Library = { people: Record<string, Share[]>; me: Share[]; pending: Pending[]; last?: Last | null };

// A damaged file is thrown and never read as an empty one.
export type VoiceStore = {
  /** Empty when there is no voices.json. */
  library(): Promise<Library>;
  saveLibrary(library: Library): Promise<'saved' | 'disk-full'>;
  /** Empty for a meeting without prints. */
  prints(meeting: string): Promise<MeetingPrints>;
  savePrints(meeting: string, prints: MeetingPrints): Promise<'saved' | 'disk-full'>;
  dropPrints(meeting: string): Promise<void>;
  printed(): Promise<string[]>;
  /** Another text whenever the library or any prints have changed. */
  version(): Promise<string>;
};
