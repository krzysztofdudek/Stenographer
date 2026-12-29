import { isUnnamed } from '../../shared/domain/names.ts';
import type { Meeting, Piece, Utterance } from './meeting.ts';

const MIN_SECONDS = 1.5;
const MAX_SECONDS = 20;
export const KEEP_PER_VOICE = 5;

export type Candidate = {
  key: string; meeting: string; folder: string; area: string; title: string; started: string; i: number; track: Utterance['track'];
  /** `<meeting>:<track>:<number>` */
  voice: string;
  start: number; end: number; guess: string; text: string; clip: string; pieces: Piece[]; unclear: boolean; current: boolean; manual: boolean; unnamed: boolean;
};

export const clipName = (meeting: string, start: number, end: number) => `${meeting}/${start.toFixed(2)}-${end.toFixed(2)}.wav`;

/**
 * The pieces to cut a line from, the likeliest first: the latest that began by the line's middle, those before it, then
 * those that begin inside the line. A line can start a moment before the piece that holds it.
 */
export function piecesFor<T extends { at: number }>(pieces: T[], start: number, end: number): T[] {
  const middle = (start + end) / 2;
  const byTime = pieces.toSorted((a, b) => a.at - b.at);
  return [...byTime.filter(({ at }) => at <= middle).reverse(), ...byTime.filter(({ at }) => at > middle && at < end)];
}

type Given = { folder: string; meeting: Meeting; utterances: Utterance[]; pieces: Partial<Record<Utterance['track'], Piece[]>>; kept: string[]; current: boolean };

/** Every utterance of the others that can still be heard, from the recording or from a sample cut before it went. */
export function candidatesOf({ folder, meeting, utterances, pieces, kept, current }: Given): Candidate[] {
  return utterances.flatMap((one) => {
    const length = one.end - one.start;
    // The microphone is the person for certain; nothing to ask.
    if (one.track === 'mic' || length < MIN_SECONDS || length > MAX_SECONDS) return [];
    // Keyed and cut by time, not by number: a meeting transcribed again numbers its utterances anew, and an answer must
    // stay with the sound it was given to.
    const at = `${one.start.toFixed(2)}-${one.end.toFixed(2)}`;
    const clip = clipName(meeting.id, one.start, one.end);
    const sound = pieces[one.track] ?? [];
    if (!sound.length && !kept.includes(clip)) return [];
    return [{
      key: `${meeting.id}@${at}`, meeting: meeting.id, folder, area: meeting.area, title: meeting.title ?? '', started: meeting.started, i: one.i, track: one.track,
      voice: `${meeting.id}:${one.voice}`, start: one.start, end: one.end, guess: one.speaker, text: one.text, clip, pieces: sound, unclear: !!one.unclear,
      current, manual: !!meeting.manual?.[one.voice], unnamed: isUnnamed(one.speaker),
    }];
  });
}

/** Answered also when a new transcription cut the utterance differently: a key alone would ask again. */
export function answeredIn(answers: { meeting: string; start: number; end: number }[]) {
  const byMeeting = new Map<string, { start: number; end: number }[]>();
  for (const one of answers) byMeeting.set(one.meeting, [...(byMeeting.get(one.meeting) ?? []), one]);
  return (candidate: { meeting: string; start: number; end: number }) => (byMeeting.get(candidate.meeting) ?? []).some((one) => Math.min(one.end, candidate.end) - Math.max(one.start, candidate.start) >= (one.end - one.start) / 2);
}

export const goodSample = (one: { unclear: boolean; start: number; end: number }) => !one.unclear && one.end - one.start >= 3 && one.end - one.start <= 12;

/** A few clear utterances of every voice nothing was answered about: what is kept when the recordings go. */
export function toKeep(candidates: Candidate[], answers: { meeting: string; start: number; end: number }[], about: Set<string>): Candidate[] {
  const heard = answeredIn(answers);
  const all = candidates.filter((one) => one.current && one.pieces.length);
  const byVoice = new Map<string, Candidate[]>();
  for (const one of all) if (!heard(one) && !about.has(one.voice)) byVoice.set(one.voice, [...(byVoice.get(one.voice) ?? []), one]);
  return [...byVoice.values()].flatMap((list) => {
    const good = list.filter(goodSample);
    return (good.length ? good : list).slice(0, KEEP_PER_VOICE);
  });
}
