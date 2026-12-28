import { baseName, minutesOf, type Meeting, type Utterance } from '../offers.ts';

const SILENT_MS = 5 * 60_000;

export function areasState({ you, settings, folders }: { you: string; settings: { name: string; folder: string | null; learnVoices: boolean }[]; folders: string[] }) {
  const names = [...new Set([...settings.map(({ name }) => name), ...[...folders].sort()])];
  return {
    you,
    areas: names.map((name) => {
      const area = settings.find((one) => one.name === name);
      return { name, copy: !!area?.folder, learns: area?.learnVoices !== false };
    }),
  };
}

export function statusState({ status, now, asks = false }: { status: { updated: string } | null; now: string; asks?: boolean }) {
  return status ? { ...status, running: Date.parse(now) - Date.parse(status.updated) < SILENT_MS, asks } : { running: false, asks };
}

export function meetingRow({ folder, meeting, audio }: { folder: string; meeting: Meeting; audio: boolean }) {
  return {
    id: meeting.id, folder: baseName(folder), title: meeting.title || 'Meeting', started: meeting.started, minutes: minutesOf(meeting), status: meeting.status,
    error: meeting.error || null, waits: meeting.waits || null, copyError: meeting.copyError || null, area: meeting.area || null, app: meeting.app || null,
    speakers: Object.keys(meeting.speakers ?? {}), audio,
  };
}

export function meetingDetail(found: { folder: string; meeting: Meeting; audio: boolean; utterances: Utterance[] }) {
  const { meeting, utterances } = found;
  const share: Record<string, number> = {};
  for (const one of utterances) share[one.speaker] = (share[one.speaker] ?? 0) + (one.end - one.start);
  return {
    ...meetingRow(found),
    windows: meeting.windows ?? [],
    utterances: utterances.map((one) => ({ i: one.i, start: one.start, end: one.end, at: one.at, speaker: one.speaker, author: one.author, track: one.track, lang: one.lang, text: one.text, unclear: !!one.unclear })),
    share,
    manual: Object.values(meeting.manual ?? {}),
    length: utterances.length ? Math.max(...utterances.map((one) => one.end)) : 0,
  };
}
