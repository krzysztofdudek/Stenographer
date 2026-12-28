export type Status = {
  updated: string;
  pid: number;
  recording: string | null;
  /** Both only while recording. */
  since?: string;
  byHand?: boolean;
  transcribing: string | null;
  queued: string[];
  microphone: 'allowed' | 'not allowed';
  accessibility: 'allowed' | 'not allowed';
  paused: boolean;
  lastError: string;
  setupDone: boolean;
  page: 'starting' | 'answers' | 'port taken';
  /** Only while a call the person refused to have recorded still runs: whose, and when it was last heard. */
  leftAlone?: { program: string; lastHeard: string }[];
};

export type AppSeen =
  | { app: 'not-running'; status: Status | null }
  | { app: 'running'; pid: number; status: Status | null }
  | { app: 'unknown'; why: string };

export type AppStatus = {
  /** `status` is null when status.json is missing or cannot be read. */
  look(): Promise<AppSeen>;
};
