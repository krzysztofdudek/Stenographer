import { VOICE_MODEL, type VoicePrint } from '../../shared/domain/voice.ts';
import type { People } from './recognise.ts';

export type Share = { meeting: string; voice: string; print: VoicePrint };
export type Shares = { people: Record<string, Share[]>; me: Share[] };

export const unit = (vector: number[]) => {
  const length = Math.hypot(...vector) || 1;
  return vector.map((x) => x / length);
};

/** A person's print: the plain mean of their shares, each meeting's voice weighing the same. */
export function personPrint(shares: Share[]) {
  const current = shares.filter(({ print }) => print.model === VOICE_MODEL);
  if (!current.length) return null;
  const sum = current.map(({ print }) => unit(print.embedding)).reduce((all, one) => all.map((x, at) => x + one[at]!));
  return {
    model: VOICE_MODEL,
    embedding: unit(sum),
    seconds: Math.round(current.reduce((total, { print }) => total + print.seconds, 0)),
    meetings: new Set(current.map(({ meeting }) => meeting)).size,
  };
}

/** The prints of everyone the library knows, the person's own under their name. */
export function peopleOf({ people, me }: Shares, you: string): People {
  const out: People = {};
  for (const [name, shares] of [...Object.entries(people), [you, me] as const]) {
    const print = personPrint(shares);
    if (print) out[name] = print;
  }
  return out;
}

const without = <L extends Shares>(library: L, gone: (share: Share) => boolean): L => ({
  ...library,
  people: Object.fromEntries(Object.entries(library.people).map(([name, shares]) => [name, shares.filter((one) => !gone(one))] as const).filter(([, shares]) => shares.length)),
  me: library.me.filter((one) => !gone(one)),
});

const given = <L extends Shares>(library: L, name: string, you: string, shares: Share[]): L => (name === you
  ? { ...library, me: [...library.me, ...shares] }
  : { ...library, people: { ...library.people, [name]: [...(library.people[name] ?? []), ...shares] } });

/** The share of a meeting's voice belongs to the one name, or to nobody: it leaves whoever had it. */
export function placeShare<L extends Shares>(library: L, you: string, share: Share, name: string | null): L {
  const rest = without(library, (one) => one.meeting === share.meeting && one.voice === share.voice);
  return name === null ? rest : given(rest, name, you, [share]);
}

export const dropMeeting = <L extends Shares>(library: L, meeting: string) => without(library, (one) => one.meeting === meeting);

export function dropMeetingOf<L extends Shares>(library: L, meeting: string, name: string): L {
  const theirs = new Set((library.people[name] ?? []).filter((one) => one.meeting === meeting));
  return without(library, (one) => theirs.has(one));
}

export function renameIn<L extends Shares>(library: L, you: string, from: string, to: string): L {
  const shares = library.people[from];
  if (!shares) return library;
  const { [from]: _, ...people } = library.people;
  return given({ ...library, people }, to, you, shares);
}

export function forgetIn<L extends Shares>(library: L, name: string): L {
  const { [name]: _, ...people } = library.people;
  return { ...library, people };
}
