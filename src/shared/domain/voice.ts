export type Track = 'mic' | 'app' | 'mixed';

// Prints of another model are not comparable with these.
export const VOICE_MODEL = 'redimnet2-b6-vox2-lm';

export type VoicePrint = { model: string; seconds: number; embedding: number[] };

export type TurnPrints = { model: string; prints: Record<string, number[]> };

export type MeetingPrints = {
  voices: Partial<Record<Track, Record<string, VoicePrint>>>;
  turns: Partial<Record<Track, TurnPrints>>;
};

/** A WAV of this many bytes is at most the header `ffmpeg` writes: it holds no sound. */
export const silent = (bytes: number) => bytes <= 80;
