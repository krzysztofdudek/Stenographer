import type { Meeting, Utterance } from './meeting.ts';

export type Time = { year: number; month: number; day: number; hour: number; minute: number; second: number };

const two = (number: number) => String(number).padStart(2, '0');
export const stamp = (at: Time) => `${at.year}.${two(at.month)}.${two(at.day)} ${two(at.hour)}.${two(at.minute)}`;
export const clockOf = (seconds: number) => `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(Math.floor(seconds) % 60)}`;
export const minutesOf = (meeting: Meeting) => (meeting.ended ? Math.round((Date.parse(meeting.ended) - Date.parse(meeting.started)) / 60000) : null);
export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export const folderName = (started: Time, title: string) => `${stamp(started)} - ${title}`.replace(/[/:]/g, ' ').slice(0, 120);

/** Whether a folder already carries the name, with or without a number after it. */
export const isNamed = (folder: string, name: string) => baseName(folder) === name || baseName(folder).replace(/ \(\d+\)$/, '') === name;

// 10 minutes and three times the recording's length, at most 3 hours; 30 minutes when the length is not known.
export function queueMinutes(meeting: Meeting) {
  const length = meeting.ended ? (Date.parse(meeting.ended) - Date.parse(meeting.started)) / 60000 : 0;
  return length > 0 ? Math.min(180, Math.ceil(10 + 3 * length)) : 30;
}

export type Raw = { start: number; end: number; speaker: number; lang: string | null; text: string; unclear?: boolean };
export type Merged = Raw & { track: Utterance['track']; voice: string };

const wordsOf = (text: string) => new Set(text.toLowerCase().match(/\p{L}+/gu) ?? []);

/**
 * The microphone also hears the others when they come out of speakers: such an utterance overlaps one of the call's
 * track in time and says the same words, and is not the person's own.
 */
export function dropEcho<T extends Raw>(mine: T[], theirs: Raw[]): T[] {
  return mine.filter((own) => !theirs.some((other) => {
    const overlap = Math.min(own.end, other.end) - Math.max(own.start, other.start);
    if (overlap <= 0 || overlap < 0.5 * (own.end - own.start)) return false;
    const a = wordsOf(own.text);
    const b = wordsOf(other.text);
    const common = [...a].filter((word) => b.has(word)).length;
    return a.size > 0 && common / new Set([...a, ...b]).size >= 0.5;
  }));
}

export function merge(tracks: Partial<Record<Utterance['track'], Raw[]>>): Merged[] {
  const all = (Object.entries(tracks) as [Utterance['track'], Raw[]][]).flatMap(([track, list]) => list.map((one) => ({ ...one, track, voice: `${track}:${track === 'mic' ? 0 : one.speaker}` })));
  return all.sort((a, b) => a.start - b.start || (a.track === 'mic' ? -1 : 1));
}

export function utterancesOf({ id, started }: Meeting, said: (Omit<Utterance, 'i' | 'at'> & { speaker: string })[]): Utterance[] {
  const from = Date.parse(started);
  return said.map((one, i) => ({
    ...(id ? { meeting: id } : {}), i, start: one.start, end: one.end, at: new Date(from + one.start * 1000).toISOString(), speaker: one.speaker, author: one.author,
    track: one.track, voice: one.voice, lang: one.lang ?? null, text: one.text, ...(one.unclear ? { unclear: true } : {}),
  }));
}

const secondsBy = <K>(utterances: Utterance[], key: (one: Utterance) => K) => {
  const out = new Map<K, number>();
  for (const one of utterances) out.set(key(one), (out.get(key(one)) ?? 0) + one.end - one.start);
  return out;
};

/** Each speaker with the voice that carries them; a name that only single utterances carry has none. */
export function speakersOf(utterances: Utterance[], names: Map<string, string>): Record<string, string | null> {
  const seconds = secondsBy(utterances, (one) => one.voice);
  const out: Record<string, string | null> = Object.fromEntries(utterances.map((one) => [one.speaker, null]));
  for (const [voice, name] of names) if (name in out && (!out[name] || seconds.get(voice)! > seconds.get(out[name]!)!)) out[name] = voice;
  return out;
}

export function markdown(meeting: Meeting, started: Time, utterances: Utterance[], you: string) {
  const who = [...new Set(utterances.map((one) => one.speaker))];
  const languages = [...new Set(utterances.map((one) => one.lang).filter(Boolean))];
  const lines = [`# ${meeting.title}`, '', `${stamp(started)}, ${minutesOf(meeting) ?? 0} min, ${meeting.app}${meeting.area ? `, ${meeting.area}` : ''}. Speakers: ${who.join(', ') || 'nobody'}. Languages: ${languages.join(', ') || '?'}.`, ''];
  let last: Utterance | null = null;
  for (const one of utterances) {
    // A reading Whisper was not sure of is marked, so that nobody takes it as said.
    const text = one.unclear ? `[unclear: ${one.text}]` : one.text;
    if (last && last.speaker === one.speaker && one.start - last.end < 3) lines[lines.length - 1] += ` ${text}`;
    else lines.push('', `**${clockOf(one.start)} ${one.speaker}:** ${text}`);
    last = one;
  }
  lines.push('', `_Recorded and transcribed on this computer by Stenographer: Whisper large-v3, speakers told apart by voice; ${meeting.tracks.mic ? `what "${you}" says comes from that microphone` : 'one mixed track'}._`);
  return `${lines.join('\n')}\n`;
}
