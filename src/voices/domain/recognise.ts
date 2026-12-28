import { isUnnamed } from '../../shared/domain/names.ts';
import { VOICE_MODEL, type MeetingPrints, type Track, type VoicePrint } from '../../shared/domain/voice.ts';

// Measured with ReDimNet2 on voices named by ear. A person's voice in one meeting against their print from the others:
// right at 0.66 or more in 95 % of cases, the best wrong person at most 0.65, so 0.7 and a lead of 0.1 named nobody wrong.
// One utterance is named by its own print only when it clearly stands apart (0.5 and a lead of 0.15: far fewer wrong people), since the speaker split also hands a sentence to the wrong voice.
const SELF_MIN = 0.65;
const PERSON_MIN = 0.7;
const LEAD = 0.1;
const UTTERANCE_MIN = 0.5;
const UTTERANCE_LEAD = 0.15;

export type People = Record<string, { embedding: number[]; model: string }>;
export type Known = { you: string; ownerPossible: boolean };
export type Said = { start: number; end: number; track: Track; voice: string };
export type Heard = { start: number; end: number; track: Track; label: string };

const cos = (a: number[], b: number[]) => a.reduce((sum, x, at) => sum + x * b[at]!, 0);

type Print = { embedding: number[]; model: string };

/** How alike two prints sound, and whether that is enough to be one person, or for a line to be its voice's. */
export const alike = {
  score: (a: Print | undefined, b: Print | undefined) => (a?.model === VOICE_MODEL && b?.model === VOICE_MODEL ? cos(a.embedding, b.embedding) : -1),
  person: PERSON_MIN,
  line: UTTERANCE_MIN,
};

const ranked = (embedding: number[], people: People, { you, ownerPossible }: Known) => Object.entries(people)
  .filter(([name, person]) => person.model === VOICE_MODEL && (ownerPossible || name !== you))
  .map(([name, person]) => [name, cos(embedding, person.embedding)] as const)
  .sort((a, b) => b[1] - a[1]);

export function recogniseUtterance(embedding: number[], people: People, known: Known): string | null {
  const [first, next] = ranked(embedding, people, known);
  if (!first || first[1] < UTTERANCE_MIN || (next && first[1] - next[1] < UTTERANCE_LEAD)) return null;
  return first[0];
}

export function recognise(voice: VoicePrint, people: People, known: Known): string | null {
  if (voice.model !== VOICE_MODEL) return null;
  const [first, next] = ranked(voice.embedding, people, known);
  if (!first) return null;
  const [name, best] = first;
  const own = name === known.you;
  if (best < (own ? SELF_MIN : PERSON_MIN)) return null;
  if (!own && next && best - next[1] < LEAD) return null;
  return name;
}

export function closest(voice: VoicePrint | undefined, people: People, known: Known, limit = 4, min = 0.3) {
  if (!voice || voice.model !== VOICE_MODEL) return [];
  return ranked(voice.embedding, people, known).map(([name, score]) => ({ name, score: Number(score.toFixed(3)) })).filter(({ score }) => score >= min).slice(0, limit);
}

export type Naming = { you: string; people: People; prints: MeetingPrints; manual: Record<string, string>; absent: string[]; heard: Heard[]; not?: Record<string, string[] | 'all'> };

/** The name of each voice of a meeting, the unnamed ones numbered in the order they first speak. */
export function namesOf(utterances: Said[], { you, people, prints, manual, absent, not = {} }: Naming): Map<string, string> {
  const firstAt = new Map<string, number>();
  for (const one of utterances) if (!firstAt.has(one.voice)) firstAt.set(one.voice, one.start);
  const named = new Map<string, string>();
  for (const voice of firstAt.keys()) {
    const [track, id] = voice.split(':') as [Track, string];
    const print = prints.voices[track]?.[id];
    if (track === 'mic') named.set(voice, you);
    else if (manual[voice]) named.set(voice, manual[voice]!);
    else if (not[voice] !== 'all') {
      const kept = not[voice];
      const open = kept ? Object.fromEntries(Object.entries(people).filter(([name]) => !kept.includes(name))) : people;
      const who = print ? recognise(print, open, { you, ownerPossible: track === 'mixed' }) : null;
      if (who && !absent.includes(who)) named.set(voice, who);
    }
  }
  let number = 0;
  for (const voice of [...firstAt.keys()].sort((a, b) => firstAt.get(a)! - firstAt.get(b)!)) if (!named.has(voice)) named.set(voice, `Speaker ${++number}`);
  return named;
}

const overlap = (a: { start: number; end: number }, b: { start: number; end: number }) => Math.min(a.end, b.end) - Math.max(a.start, b.start);

// The name given by ear to a sample inside this utterance.
function heardAs(utterance: Said, heard: Heard[]) {
  let best: string | null = null;
  let most = 0;
  for (const answer of heard) {
    const shared = overlap(utterance, answer);
    if (answer.track === utterance.track && shared >= (answer.end - answer.start) / 2 && shared > most) [best, most] = [answer.label, shared];
  }
  return best;
}

/**
 * Each utterance's speaker: what the person heard in it, else its own print when that clearly says someone else than its
 * voice (not where they named the voice themselves), else its voice.
 */
export function speakersOfEach<T extends Said>(utterances: T[], naming: Naming): (T & { speaker: string; author: 'me' | 'person' | 'unknown' })[] {
  const names = namesOf(utterances, naming);
  const { you, people, prints, manual, absent, heard } = naming;
  const here = (name: string | null) => (name && !absent.includes(name) ? name : null);
  return utterances.map((one) => {
    const track = one.voice.split(':')[0] as Track;
    const turns = prints.turns[track];
    const print = turns?.model === VOICE_MODEL ? turns.prints[one.start.toFixed(2)] : undefined;
    const own = print && !manual[one.voice] ? here(recogniseUtterance(print, people, { you, ownerPossible: track === 'mixed' })) : null;
    const speaker = (track !== 'mic' ? here(heardAs(one, heard)) : null) || own || names.get(one.voice)!;
    const author = speaker === you ? 'me' as const : track === 'app' || !isUnnamed(speaker) ? 'person' as const : 'unknown' as const;
    return { ...one, speaker, author };
  });
}
