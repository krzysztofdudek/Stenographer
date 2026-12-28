import type { Track } from '../../shared/domain/voice.ts';

export type Status = 'recording' | 'recorded' | 'transcribing' | 'done' | 'empty' | 'failed';

export type Piece = { file: string; at: number };

export type Meeting = {
  id: string;
  started: string;
  ended?: string;
  app: string;
  area: string;
  tracks: Partial<Record<Track, Piece[]>>;
  windows?: string[];
  status: Status;
  title?: string | null;
  attempts?: number;
  waits?: 'models' | 'settings' | null;
  error?: string | null;
  transcribed?: string;
  utterances?: number;
  speakers?: Record<string, string | null>;
  manual?: Record<string, string>;
  absent?: string[];
  copy?: string | null;
  copyError?: string | null;
  source?: string;
  /** At most two lines drawn for a random check. */
  checks?: DrawnLine[];
};

export type DrawnLine = { line: string; order: number };

export type Utterance = {
  /** The meeting's id. A transcript written before the field has none until its next writing. */
  meeting?: string;
  i: number;
  start: number;
  end: number;
  at: string;
  speaker: string;
  author: 'me' | 'person' | 'unknown';
  track: Track;
  voice: string;
  lang: string | null;
  text: string;
  unclear?: boolean;
};
