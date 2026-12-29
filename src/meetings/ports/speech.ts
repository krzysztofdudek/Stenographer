import type { TurnPrints, VoicePrint } from '../../shared/domain/voice.ts';

export type Heard = { start: number; end: number; speaker: number; lang: string | null; text: string; unclear?: boolean };
export type Track = { seconds: number; utterances: Heard[]; voices: Record<string, VoicePrint>; turns?: TurnPrints };
export type Asked = { speakers: 'one' | 'many'; glossary: string[]; languages: string[] };

export type Speech = {
  /** The models that are not there and are needed, by the names a person reads; none when all are. */
  missing(speakers: 'one' | 'many'): Promise<string[]>;
  /** `file` is an absolute path of a recording in any form ffmpeg reads; `at` is its offset in seconds. Of a piece with `seconds` nothing later is heard. */
  track(pieces: { file: string; at: number; seconds?: number }[], asked: Asked): Promise<Track | { failed: string }>;
  /**
   * One print for each clip, in the order given, null for one that cannot be read or is too short; a relative name is a
   * kept sample of the sample store.
   */
  clips(files: string[]): Promise<{ model: string; embeddings: (number[] | null)[] } | { failed: string }>;
  /** Removes the sound a cut-off transcription left in its work folder; what a running one works with stays. */
  sweep(): Promise<void>;
};
