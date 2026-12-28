import type { Track } from '../../shared/domain/voice.ts';

export type Answer = {
  key: string;
  meeting: string;
  i: number;
  track: Track;
  voice: string;
  guess: string;
  start: number;
  end: number;
  /** `<meeting>/<name>.wav` under data/samples. */
  clip: string;
  text: string;
  label: string;
  badText?: boolean;
  /** Missing means `line`. */
  about?: 'voice' | 'line';
  /** `badText`, `reviewed`, `random` and the label `?far` are no longer written, but read and kept. */
  check?: 'drawn' | 'random';
  reviewed?: boolean;
  was?: string;
  at: string;
};

export type SampleStore = {
  /** The last answer of each key; a torn line is left out. */
  answers(): Promise<Answer[]>;
  addAnswer(answer: Answer): Promise<'saved' | 'disk-full'>;
  saveAnswers(answers: Answer[]): Promise<'saved' | 'disk-full'>;
  keep(clip: string, wav: Uint8Array): Promise<'saved' | 'disk-full'>;
  sample(clip: string): Promise<Uint8Array | null>;
  /** The clips kept of a meeting. */
  samples(meeting: string): Promise<string[]>;
  dropSample(clip: string): Promise<void>;
  dropSamples(meeting: string): Promise<void>;
  /** Another text whenever an answer or a sample has changed. */
  version(): Promise<string>;
};
