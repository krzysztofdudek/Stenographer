export type Sound = {
  /** Null when the file holds no sound that can be read. */
  seconds(file: string): Promise<number | null>;
  /** Writes the sound of `input` to `output` as a 16 kHz mono WAV; `seconds` keeps only that many from its start. */
  convert(input: string, output: string, seconds?: number): Promise<'converted' | { failed: string }>;
  /** A 16 kHz mono WAV from `start` to `end`, in seconds of the meeting, out of the pieces that hold it. */
  cut(pieces: { file: string; at: number }[], start: number, end: number): Promise<{ wav: Uint8Array } | 'no-sound' | { failed: string }>;
};
