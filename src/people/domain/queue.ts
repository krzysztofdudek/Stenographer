import { isPersonName, isUnnamed } from '../../shared/domain/names.ts';
import type { MeetingPrints, Track, VoicePrint } from '../../shared/domain/voice.ts';
import { answeredIn, drawnKey, goodSample, type Candidate, type Meeting, type Utterance } from '../../meetings/offers.ts';
import { alike, answersAbout, keptFrom, localVoice, namesOf, type Answer, type People } from '../../voices/offers.ts';

const WORTH_LINES = 10;
const WORTH_SHARE = 0.005;
const CHECK_AFTER_ANSWERS = 9;
const CHECK_AFTER_MEETINGS = 5;
const CHECKS_COUNTED = 100;
const SAMPLES = 5;

/** What is known of a finished meeting. */
export type Summary = { folder: string; meeting: Meeting; utterances: Utterance[]; prints: MeetingPrints; candidates: Candidate[] };

export type Asks = 'who' | 'check' | 'too';
export type Question = { asks: Asks; key: string; summary: Summary; voice: string; line: Utterance; samples: Candidate[]; guess: string; other: string | null; reach: number; meetings: number; most: boolean };

export const WHYS = ['little', 'guest', 'not sure', 'several', 'not speech', 'no sample'] as const;
export type Why = (typeof WHYS)[number];

type Known = { you: string; people: People; answers: Answer[]; learns: (area: string) => boolean };
type Voice = { summary: Summary; voice: string; print: VoicePrint | undefined; lines: Utterance[]; samples: Candidate[] };

export const lineKey = (meeting: string, line: { start: number; end: number }) => `${meeting}@${drawnKey(line)}`;

const whyOf = (label: string): Why | null => ({ '?guest': 'guest', '?several': 'several', '?noise': 'not speech', '?dont-know': 'not sure', '?unknown': 'not sure' } as const)[label] ?? null;

/** The good samples first, and of those the one that sounds most like its voice. */
function samplesOf({ prints, candidates }: Summary, meeting: string, voice: string, print: VoicePrint | undefined) {
  const [track] = voice.split(':') as [Track];
  const turns = prints.turns[track];
  const near = (one: Candidate) => {
    const own = turns?.prints[one.start.toFixed(2)];
    return own && turns ? alike.score(print, { model: turns.model, embedding: own }) : -1;
  };
  return candidates.filter((one) => one.voice === `${meeting}:${voice}`)
    .sort((a, b) => Number(goodSample(b)) - Number(goodSample(a)) || near(b) - near(a) || a.start - b.start);
}

function voicesIn(summary: Summary, { you, people, answers }: Known) {
  const { meeting, utterances, prints } = summary;
  const names = namesOf(utterances, { you, people, prints, manual: meeting.manual ?? {}, absent: meeting.absent ?? [], heard: [], not: keptFrom(answers, meeting) });
  const heard = answeredIn(answers);
  return [...names].filter(([voice]) => !voice.startsWith('mic:')).map(([voice, name]) => {
    const [track, id] = voice.split(':') as [Track, string];
    const print = prints.voices[track]?.[id];
    const playable = samplesOf(summary, meeting.id, voice, print).filter((one) => !heard({ meeting: meeting.id, start: one.start, end: one.end }));
    return { name, summary, voice, print, lines: utterances.filter((one) => one.voice === voice), samples: playable };
  });
}

/** Of the last random checks that could be told, how often the name given by itself was right. */
function checksOf(answers: Answer[]) {
  const told = answers.filter((one) => one.check === 'drawn' && one.guess !== '' && !['?dont-know', '?several', '?noise'].includes(one.label))
    .sort((a, b) => a.at.localeCompare(b.at)).slice(-CHECKS_COUNTED);
  return { right: told.filter((one) => one.label === one.guess).length, told: told.length };
}

function checkDue(summaries: Summary[], answers: Answer[]) {
  const last = answers.filter((one) => one.check === 'drawn').sort((a, b) => a.at.localeCompare(b.at)).at(-1);
  const since = answers.filter((one) => one !== last && (!last || one.at >= last.at)).length;
  const meetings = summaries.filter(({ meeting }) => !last || (meeting.transcribed ?? '') > last.at).length;
  return since >= CHECK_AFTER_ANSWERS || meetings >= CHECK_AFTER_MEETINGS;
}

/** The line to check: the lowest drawn one that still carries a name given by itself. */
function check(summaries: Summary[], { you, answers }: Known): Question | null {
  const heard = answeredIn(answers);
  let best: { order: number; question: Question } | null = null;
  for (const summary of summaries) {
    const { meeting, utterances, candidates } = summary;
    for (const { line, order } of meeting.checks ?? []) {
      if (best && best.order <= order) continue;
      const sample = candidates.find((one) => drawnKey(one) === line);
      const said = utterances.find((one) => drawnKey(one) === line);
      if (!sample || !said || heard(sample) || meeting.manual?.[said.voice] || isUnnamed(said.speaker) || said.speaker === you) continue;
      best = { order, question: { asks: 'check', key: sample.key, summary, voice: said.voice, line: said, samples: [sample], guess: said.speaker, other: null, reach: 0, meetings: 0, most: false } };
    }
  }
  return best?.question ?? null;
}

const questionOf = (asks: Asks, one: Voice, more: Pick<Question, 'guess' | 'other' | 'reach' | 'meetings' | 'most'>): Question => {
  const first = one.samples[0];
  const line = (first && one.lines.find((said) => said.start === first.start && said.end === first.end)) || one.lines[0]!;
  const samples = one.samples.length > SAMPLES ? [one.samples[0]!, ...one.samples.slice(1).filter((_, at) => at % Math.floor((one.samples.length - 1) / (SAMPLES - 1)) === 0).slice(0, SAMPLES - 1)] : one.samples;
  return { asks, key: lineKey(one.summary.meeting.id, line), summary: one.summary, voice: one.voice, line, samples, ...more };
};

/** "Is it Dan too?": after "not Bob but Dan", every voice somebody named Bob that sounds like Dan. */
function again(voices: (Voice & { name: string })[], { people, answers }: Known) {
  const found = new Map<string, Question>();
  for (const no of answers) {
    if (!isPersonName(no.guess) || !isPersonName(no.label) || no.guess === no.label) continue;
    if (!voices.some(({ summary }) => summary.meeting.id === no.meeting && answersAbout([no], summary.meeting).length)) continue;
    for (const one of voices) {
      const { meeting } = one.summary;
      const at = `${meeting.id}:${one.voice}`;
      if (found.has(at) || meeting.manual?.[one.voice] !== no.guess || alike.score(one.print, people[no.label]) < alike.person) continue;
      if (answersAbout(answers, meeting).some((other) => other !== no && localVoice(other) === one.voice && other.at >= no.at)) continue;
      found.set(at, questionOf('too', one, { guess: no.guess, other: no.label, reach: 0, meetings: 0, most: false }));
    }
  }
  return [...found.values()];
}

/** Everything the screen of Ears is made of, worked out of the meetings, the library and the answers. */
export function workOut(summaries: Summary[], known: Known) {
  const { you, answers, learns } = known;
  const voices = summaries.flatMap((summary) => voicesIn(summary, known));
  const others = summaries.flatMap(({ utterances }) => utterances.filter((one) => one.track !== 'mic' && one.speaker !== you));
  const lines = { all: others.length, named: others.filter((one) => !isUnnamed(one.speaker)).length };

  const nameless = voices.filter((one) => isUnnamed(one.name))
    .map((one) => ({ ...one, unnamed: one.lines.filter((said) => isUnnamed(said.speaker)) }));
  const answered = new Map<string, Answer>();
  for (const summary of summaries) for (const one of answersAbout(answers, summary.meeting)) answered.set(`${summary.meeting.id}:${localVoice(one)}`, one);
  const at = (one: Voice) => `${one.summary.meeting.id}:${one.voice}`;
  /** The voice and those a name for it would reach; in an area that teaches nothing, it alone. */
  const reached = (one: Voice) => nameless.filter((other) => other === one || at(other) === at(one)
    || (learns(one.summary.meeting.area) && learns(other.summary.meeting.area) && alike.score(one.print, other.print) >= alike.person));

  const quiet = new Map<string, Why>();
  for (const [voice, one] of answered) {
    if (!['?guest', '?dont-know', '?unknown'].includes(one.label)) continue;
    const source = voices.find((other) => at(other) === voice);
    if (!source) continue;
    const near = nameless.filter((other) => at(other) === voice || alike.score(source.print, other.print) >= alike.person);
    const since = new Set(near.filter(({ summary }) => (summary.meeting.transcribed ?? '') > one.at).map(({ summary }) => summary.meeting.id));
    if (since.size < 2) for (const other of near) quiet.set(at(other), whyOf(one.label)!);
  }

  const worth = Math.min(WORTH_LINES, WORTH_SHARE * others.length);
  const asked: Question[] = [];
  const why = new Map<string, Why>();
  for (const one of nameless) {
    const answer = answered.get(at(one));
    const reason = (answer && whyOf(answer.label)) || quiet.get(at(one));
    if (reason) why.set(at(one), reason);
    else if (!one.samples.length) why.set(at(one), 'no sample');
    else {
      const all = reached(one);
      const reach = all.reduce((sum, other) => sum + other.unnamed.length, 0);
      const meetings = new Set(all.map(({ summary }) => summary.meeting.id)).size;
      if (answer || (reach < worth && meetings < 2)) why.set(at(one), 'little');
      else asked.push(questionOf('who', one, { guess: one.name, other: null, reach, meetings, most: false }));
    }
  }
  asked.sort((a, b) => b.reach - a.reach || b.summary.meeting.started.localeCompare(a.summary.meeting.started));
  if (asked[0]) asked[0].most = true;

  const older = answers.filter((one) => whyOf(one.label));
  const left = new Map<Why, { voices: Set<string>; lines: number }>();
  for (const one of nameless) {
    const reason = why.get(at(one));
    if (!reason) continue;
    for (const said of one.unnamed) {
      const its = older.find((answer) => answer.meeting === one.summary.meeting.id && answeredIn([answer])({ meeting: answer.meeting, start: said.start, end: said.end }));
      const under = (its && whyOf(its.label)) || reason;
      const so = left.get(under) ?? { voices: new Set<string>(), lines: 0 };
      so.voices.add(at(one));
      so.lines++;
      left.set(under, so);
    }
  }

  const too = again(voices, known);
  const drawn = checkDue(summaries, answers) ? check(summaries, known) : null;
  return {
    lines,
    checks: checksOf(answers),
    left: WHYS.flatMap((reason) => (left.has(reason) ? [{ why: reason, voices: left.get(reason)!.voices.size, lines: left.get(reason)!.lines }] : [])),
    /** In the order they are asked. */
    questions: [...too, ...(drawn ? [drawn] : []), ...asked],
  };
}
