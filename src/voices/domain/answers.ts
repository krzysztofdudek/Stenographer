export type About = { meeting: string; voice: string; label: string; guess: string; about?: 'voice' | 'line'; at: string };

/** An answer from before `about` was written speaks of its voice only when the voice got its label, or it is `?several`. */
export const aboutVoice = (answer: About, manual: Record<string, string> | undefined) => (answer.about
  ? answer.about === 'voice'
  : answer.label === '?several' || manual?.[localVoice(answer)] === answer.label);

/** `<track>:<number>`, as the meeting's own files name a voice. */
export const localVoice = ({ meeting, voice }: { meeting: string; voice: string }) => (voice.startsWith(`${meeting}:`) ? voice.slice(meeting.length + 1) : voice);

type Heard = { id: string; manual?: Record<string, string>; transcribed?: string };

/** The answers about the voices a meeting has now: a later transcription gives it new ones. */
export const answersAbout = <A extends About>(answers: A[], meeting: Heard) =>
  answers.filter((one) => one.meeting === meeting.id && !(meeting.transcribed && one.at < meeting.transcribed) && aboutVoice(one, meeting.manual));

/** The names a voice must not get by itself; 'all' when it is several people. */
export function keptFrom(answers: About[], meeting: Heard) {
  const out: Record<string, string[] | 'all'> = {};
  for (const one of answersAbout(answers, meeting)) {
    const voice = localVoice(one);
    const before = out[voice];
    if (one.label === '?several') out[voice] = 'all';
    else if ((one.label === '?unknown' || one.label === '?guest') && before !== 'all') out[voice] = [...(before ?? []), one.guess];
  }
  return out;
}
