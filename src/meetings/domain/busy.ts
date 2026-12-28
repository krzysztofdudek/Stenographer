const FRESH_MS = 6_000; // the app writes its status every 2 seconds
const RETRY_MS = 6 * 60_000; // the app tries a failed transcription once more after 5 minutes, which macOS may stretch

type Status = { updated: string; pid: number; recording: string | null; transcribing: string | null; queued: string[]; leftAlone?: unknown[] };
export type Seen =
  | { app: 'not-running'; status: Status | null }
  | { app: 'running'; pid: number; status: Status | null }
  | { app: 'unknown'; why: string };
export type Written = { status: string; attempts?: number; changed: string };

/** Why the app must not be stopped or replaced now, else null. What cannot be found out counts as recording. */
export function whyBusy(seen: Seen, now: string, meetings: Written[]): string | null {
  if (seen.app === 'unknown') return `${seen.why}: counted as recording`;
  if (seen.app === 'not-running') return null;
  const status = seen.status;
  if (!status) return 'the app runs and gives no status: counted as recording';
  if (status.pid !== seen.pid || !(Math.abs(Date.parse(now) - Date.parse(status.updated)) <= FRESH_MS)) return 'the app runs and its status is not current (an open menu stops it too): counted as recording';
  if (status.recording) return 'a meeting is being recorded';
  if (status.transcribing || !Array.isArray(status.queued) || status.queued.length) return 'a meeting is being transcribed or waits for it';
  // A new app would have to be told again, and might record what was refused.
  if (status.leftAlone?.length) return 'a call you refused is still running';
  // What the status does not say yet: a meeting.json is written before its sound starts, so one younger than the status is a
  // recording that has just begun, and an older one is left over from a crash. And a retry waits only in the app's memory.
  for (const one of meetings) {
    if (Date.parse(one.changed) < Date.parse(now) - RETRY_MS) continue;
    if (one.status === 'recording' && Date.parse(one.changed) >= Date.parse(status.updated)) return 'a meeting is being recorded';
    if (one.status === 'failed' && !((one.attempts ?? 0) >= 2)) return 'a failed transcription is about to be tried again';
  }
  return null;
}
