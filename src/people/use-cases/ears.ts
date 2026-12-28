import { isPersonName, isUnnamed } from '../../shared/domain/names.ts';
import { isRefusal, refuse, type Refusal } from '../../shared/domain/result.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import type { Track } from '../../shared/domain/voice.ts';
import { locked, settingsNow, type Meeting, type Utterance } from '../../meetings/offers.ts';
import { alike, closest, namesOf, peopleOf, placeShare, localVoice, type Answer, type Library } from '../../voices/offers.ts';
import { givesName, KINDS, takesAway } from '../domain/answering.ts';
import { lineKey, workOut, type Asks, type Question, type Summary } from '../domain/queue.ts';
import type { Context } from './context.ts';
import { finishChanges } from './persons.ts';

type Last = NonNullable<Library['last']>;
type Step = Extract<Library['pending'][number], { kind: 'answer' | 'undo' }>;
type Effect = NonNullable<Last['effect']>;
export type Given = { key: string; asks: string; guess: string; label: string };
export type Note = { kind: 'full' } | { kind: 'undone'; effect: Effect | null; gone: boolean };

const full = () => refuse('the disk is full');
const changed = () => refuse('that voice has another name now');
const nothing = () => refuse('Nothing to take back');
const isAsks = (value: string): value is Asks => value === 'who' || value === 'check' || value === 'too';

/** What the lines of others went through when the meetings were named again. */
function tallied() {
  const effect: Effect = { meetings: 0, given: 0, named: 0, renamed: 0, lost: 0 };
  return {
    effect,
    /** Called once for each meeting whose texts were written. */
    told(before: Utterance[], after: Utterance[]) {
      let moved = false;
      let named = false;
      after.forEach((now, at) => {
        const was = before[at]!;
        if (now.track === 'mic' || was.speaker === now.speaker || (isUnnamed(was.speaker) && isUnnamed(now.speaker))) return;
        effect[isUnnamed(now.speaker) ? 'lost' : isUnnamed(was.speaker) ? 'named' : 'renamed']++;
        moved = true;
        named ||= !isUnnamed(now.speaker);
      });
      if (moved) effect.meetings++;
      if (named) effect.given++;
    },
  };
}

export function ears(context: Context) {
  const known = new Map<string, { version: string; summary: Summary }>();
  let looking: { read: number; all: number } | null = null;
  let tail: Promise<unknown> = Promise.resolve();
  let writing = false;
  let fault: string | null = null;
  let note: Note | null = null;
  let shown: { key: string; asks: Asks } | null = null;

  async function summaryOf(folder: string, meeting: Meeting, anew: boolean): Promise<Summary> {
    const version = await context.store.version(folder);
    const held = known.get(folder);
    if (held && held.version === version && !anew) return (held.summary = { ...held.summary, meeting });
    const summary = {
      folder, meeting,
      utterances: await context.store.utterances(folder),
      prints: await context.voices.printsNow(meeting.id),
      candidates: await context.meetings.candidatesIn(folder, meeting),
    };
    known.set(folder, { version, summary });
    return summary;
  }

  async function summaries(progress = (_: number, __: number) => {}) {
    const done = (await context.meetings.all()).filter(({ meeting }) => meeting.status === 'done' && meeting.id);
    const out: Summary[] = [];
    for (const [at, { folder, meeting }] of done.entries()) {
      progress(at, done.length);
      out.push(await summaryOf(folder, meeting, false));
    }
    for (const folder of known.keys()) if (!done.some((one) => one.folder === folder)) known.delete(folder);
    return out;
  }

  const knownNow = async (settings: Settings) => ({
    you: settings.you,
    people: peopleOf(await context.voices.libraryNow(), settings.you),
    answers: await context.voices.answersNow(),
    learns: (area: string) => settings.areas.find(({ name }) => name === area)?.learnVoices !== false,
  });

  async function cut(question: Question) {
    const first = question.samples[0];
    if (first) await context.meetings.cutClip(first);
  }

  /** The question on the screen: the one shown before while it still is one, else the first in order. */
  async function ask(settings: Settings) {
    let all = await summaries();
    const pick = (questions: Question[]) => questions.find((one) => one.key === shown?.key && one.asks === shown.asks) ?? questions[0] ?? null;
    let work = workOut(all, await knownNow(settings));
    const first = pick(work.questions);
    if (first) {
      // Its sound may have gone since its meeting was read.
      const fresh = await summaryOf(first.summary.folder, first.summary.meeting, true);
      all = all.map((one) => (one.folder === fresh.folder ? fresh : one));
      work = workOut(all, await knownNow(settings));
    }
    const question = pick(work.questions);
    shown = question && { key: question.key, asks: question.asks };
    if (question) await cut(question);
    return { all, work, question };
  }

  /** The people answered most first, then the others the library knows; the person too, who is in a mixed recording. */
  async function names(you: string) {
    const count = new Map<string, number>();
    for (const one of await context.voices.answersNow()) if (one.label && !one.label.startsWith('?')) count.set(one.label, (count.get(one.label) ?? 0) + 1);
    const out = [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)!);
    for (const name of [you, ...Object.keys((await context.voices.libraryNow()).people).sort()]) if (!out.includes(name)) out.push(name);
    return out;
  }

  async function around(question: Question, you: string) {
    const [track, id] = question.voice.split(':') as [Track, string];
    const { utterances, prints, meeting } = question.summary;
    const at = utterances.findIndex((one) => one.start === question.line.start && one.end === question.line.end);
    const suggest = closest(prints.voices[track]?.[id], peopleOf(await context.voices.libraryNow(), you), { you, ownerPossible: track === 'mixed' });
    return {
      suggest,
      here: Object.keys(meeting.speakers ?? {}).filter((name) => !isUnnamed(name)),
      before: utterances.slice(Math.max(0, at - 2), at),
      after: utterances.slice(at + 1, at + 3),
    };
  }

  async function lastSeen(settings: Settings, last: Last | null | undefined) {
    if (!last) return null;
    const found = (await context.meetings.all()).find(({ meeting }) => meeting.id === last.meeting);
    const area = found?.meeting.area ?? null;
    return { ...last, area, teaches: area === null || settings.areas.find(({ name }) => name === area)?.learnVoices !== false };
  }

  async function look() {
    const settings = await settingsNow(context);
    if (isRefusal(settings)) return settings;
    if (fault !== null) {
      const why = fault;
      fault = null;
      return refuse(why);
    }
    const library = await context.voices.libraryNow();
    const said = { last: await lastSeen(settings, library.last), note, writing };
    if (looking) {
      return { ...said, looking, lines: { named: 0, all: 0 }, checks: { right: 0, told: 0 }, waiting: 0, left: [], question: null, people: await names(settings.you) };
    }
    const { work, question } = await ask(settings);
    return {
      ...said,
      looking: null,
      lines: work.lines,
      checks: work.checks,
      waiting: work.questions.length,
      left: work.left,
      question: question && { ...question, ...(await around(question, settings.you)) },
      people: await names(settings.you),
    };
  }

  const learns = (settings: Settings, meeting: Meeting) => settings.areas.find(({ name }) => name === meeting.area)?.learnVoices !== false;
  const found = async (id: string) => (await context.meetings.all()).find(({ meeting }) => meeting.id === id);

  /** The share of the answered voice goes where the answer says; a second time changes nothing. */
  async function place(library: Library, settings: Settings, answer: Answer) {
    const name = givesName(answer);
    if (!name && !takesAway(answer)) return library;
    const at = await found(answer.meeting);
    const voice = localVoice(answer);
    const [track, id] = voice.split(':') as [Track, string];
    const print = (await context.voices.prints(answer.meeting)).voices[track]?.[id];
    if (!at || !print) return library;
    return placeShare(library, settings.you, { meeting: answer.meeting, voice, print }, name && learns(settings, at.meeting) ? name : null);
  }

  async function mend(answer: Answer) {
    const name = givesName(answer);
    const at = await found(answer.meeting);
    if (!at || (!name && !takesAway(answer))) return null;
    const { folder, meeting } = at;
    const voice = localVoice(answer);
    if (name) {
      meeting.manual = { ...meeting.manual, [voice]: name };
      meeting.absent = (meeting.absent ?? []).filter((one) => one !== name);
    } else delete meeting.manual?.[voice];
    return (await context.store.save(folder, meeting)) === 'disk-full' ? full() : null;
  }

  /** Step 3 of an answer: its line among the answers, then what the meeting's file says. */
  async function writeAnswer(answer: Answer) {
    // Done a second time after a stop, the line stands there already.
    if (!(await context.voices.answers()).some((one) => one.key === answer.key && JSON.stringify(one) === JSON.stringify(answer))) {
      const saved = await context.voices.addAnswer(answer);
      context.voices.forgetRead();
      if (saved === 'disk-full') return full();
    }
    return mend(answer);
  }

  /** The share goes back to whom it was from. */
  async function unplace(library: Library, settings: Settings, last: Last) {
    const at = await found(last.meeting);
    const its = { meeting: last.meeting, voice: last.voice };
    const none = placeShare(library, settings.you, { ...its, print: { model: '', seconds: 0, embedding: [] } }, null);
    const had = last.before.share;
    return had && (!at || learns(settings, at.meeting)) ? placeShare(none, settings.you, had.share, had.name) : none;
  }

  async function unwrite(last: Last) {
    const kept = (await context.voices.answers()).filter((one) => one.key !== last.key);
    const saved = await context.voices.saveAnswers(last.before.answer ? [...kept, last.before.answer] : kept);
    context.voices.forgetRead();
    if (saved === 'disk-full') return full();
    const at = await found(last.meeting);
    if (!at || last.about !== 'voice') return null;
    const { folder, meeting } = at;
    const manual = { ...meeting.manual };
    if (last.before.manual === null) delete manual[last.voice];
    else manual[last.voice] = last.before.manual;
    meeting.manual = manual;
    if (last.before.absent) meeting.absent = [...new Set([...(meeting.absent ?? []), last.label])];
    return (await context.store.save(folder, meeting)) === 'disk-full' ? full() : null;
  }

  const same = (a: Library['pending'][number], step: Step) => a.kind === step.kind
    && (a.kind === 'answer' && step.kind === 'answer' ? a.answer.key === step.answer.key : a.kind === 'undo' && step.kind === 'undo' && a.of.at === step.of.at);

  /** Every meeting named again with what the step left, then the step is done with. */
  async function follow(step: Step, first: boolean): Promise<Effect | Refusal> {
    const tally = tallied();
    const passed = await context.meetings.relabelAll(tally.told);
    if (isRefusal(passed)) return passed;
    const failed = await locked(context, 'person', async () => {
      const library = await context.voices.library();
      // A pass that a stop cut has counted only a part, so the sentence then has no numbers.
      if (first && step.kind === 'answer' && library.last?.key === step.answer.key && library.last.at === step.answer.at) library.last.effect = tally.effect;
      library.pending = library.pending.filter((one) => !same(one, step));
      const saved = await context.voices.saveLibrary(library);
      context.voices.forgetRead();
      return saved === 'disk-full' ? full() : null;
    });
    return failed ?? tally.effect;
  }

  /** What a stop left of an answer, an undo, a renaming or a forgetting. */
  async function finish(): Promise<Refusal | null> {
    const settings = await settingsNow(context);
    for (const step of (await context.voices.library()).pending) {
      if (step.kind !== 'answer' && step.kind !== 'undo') continue;
      if (isRefusal(settings)) return settings;
      const failed = await locked(context, 'person', async () => {
        const library = await context.voices.library();
        const next = step.kind === 'answer' ? await place(library, settings, step.answer) : await unplace(library, settings, step.of);
        if ((await context.voices.saveLibrary(next)) === 'disk-full') return full();
        context.voices.forgetRead();
        return step.kind === 'answer' ? writeAnswer(step.answer) : unwrite(step.of);
      });
      if (failed) return failed;
      const followed = await follow(step, false);
      if (isRefusal(followed)) return followed;
    }
    return finishChanges(context);
  }

  type After<T> = { result: T; after?: () => Promise<void> };

  /** One at a time: what comes while a pass runs waits for its end. */
  function inTurn<T>(act: () => Promise<After<T>>): Promise<T> {
    const run = tail.then(act);
    tail = run.then(async ({ after }) => {
      if (!after) return;
      writing = true;
      try {
        await after();
      } catch (error) {
        // Nobody waits for the pass: the next look of the page says what happened.
        fault = error instanceof Error ? error.message : String(error);
      } finally {
        writing = false;
      }
    }, () => {
      // The fault has reached the one who asked; only the turn goes on.
    });
    return run.then(({ result }) => result);
  }

  const passing = (step: Step) => async () => {
    const effect = await follow(step, true);
    if (isRefusal(effect)) note = { kind: 'full' };
    else if (step.kind === 'undo') note = { kind: 'undone', effect, gone: !(await found(step.of.meeting)) };
  };

  /** The line a key points at, in its meeting as it is now. */
  async function lineAt(key: string) {
    const [id] = key.split('@') as [string];
    const at = await found(id);
    if (!at || at.meeting.status !== 'done') return null;
    const utterances = await context.store.utterances(at.folder);
    const line = utterances.find((one) => one.track !== 'mic' && lineKey(id, one) === key);
    return line ? { ...at, utterances, line } : null;
  }

  async function record(settings: Settings, { key, asks, guess, label }: Given & { asks: Asks }) {
    const at = await lineAt(key);
    if (!at) return refuse('no such line');
    const { folder, meeting, line } = at;
    const [track, id] = line.voice.split(':') as [Track, string];
    const prints = await context.voices.prints(meeting.id);
    const manual = meeting.manual?.[line.voice] ?? null;
    if (asks === 'too' ? manual !== guess : asks === 'check' ? line.speaker !== guess : !isUnnamed(line.speaker) || manual !== null) return changed();
    if (asks === 'check' && !meeting.checks?.some((one) => `${meeting.id}@${one.line}` === key)) return changed();
    const turns = prints.turns[track];
    const own = turns?.prints[line.start.toFixed(2)];
    const moves = asks !== 'check' || (label !== guess && !['?dont-know', '?several', '?noise'].includes(label)
      && !!own && alike.score({ model: turns!.model, embedding: own }, prints.voices[track]?.[id]) >= alike.line);
    const candidate = (await context.meetings.candidatesIn(folder, meeting)).find((one) => one.key === key);
    if (candidate) await context.meetings.cutClip(candidate);
    const stamp = context.clock.now();
    const answer: Answer = {
      key, meeting: meeting.id, i: line.i, track: line.track, voice: `${meeting.id}:${line.voice}`, guess, start: line.start, end: line.end,
      clip: candidate?.clip ?? `${meeting.id}/${line.start.toFixed(2)}-${line.end.toFixed(2)}.wav`, text: line.text, label,
      about: moves ? 'voice' : 'line', ...(asks === 'check' ? { check: 'drawn' as const } : {}), at: stamp,
    };
    const library = await context.voices.library();
    const whose = Object.entries({ ...library.people, [settings.you]: library.me })
      .flatMap(([name, shares]) => shares.filter((one) => one.meeting === meeting.id && one.voice === line.voice).map((share) => ({ name, share })))[0] ?? null;
    const last: Last = {
      key, at: stamp, meeting: meeting.id, voice: line.voice, asks, guess, label, about: answer.about!, effect: null,
      before: { answer: (await context.voices.answers()).find((one) => one.key === key) ?? null, manual, absent: !!meeting.absent?.includes(label), share: whose },
    };
    const next = await place(library, settings, answer);
    const step: Step = { kind: 'answer', answer };
    if ((await context.voices.saveLibrary({ ...next, last, pending: [...next.pending, step] })) === 'disk-full') return full();
    context.voices.forgetRead();
    return step;
  }

  async function firstLook() {
    try {
      const failed = await inTurn(async () => ({ result: await finish() }));
      if (failed) fault = failed.refused;
      await summaries((read, all) => { looking = { read, all }; });
    } catch (error) {
      // Nobody waits for this: the next look of the page says what happened.
      fault = error instanceof Error ? error.message : String(error);
    } finally {
      looking = null;
    }
  }

  return {
    look,
    /** Reads every meeting once, while the page answers in between. */
    start() {
      looking = { read: 0, all: 0 };
      void firstLook();
    },
    /** Until the pass of the last answer has ended. */
    settled: () => tail.then(() => {}),
    finishChanges: () => inTurn(async () => ({ result: await finish() })),
    /** A change of a person, after what was left pending. */
    whenDone: <T>(change: () => Promise<T>) => inTurn<T | Refusal>(async () => ({ result: (await finish()) ?? (await change()) })),
    answer(given: Given) {
      return inTurn<Refusal | null>(async () => {
        const settings = await settingsNow(context);
        if (isRefusal(settings)) return { result: settings };
        const unfinished = await finish();
        if (unfinished) return { result: unfinished };
        const { asks } = given;
        const label = given.label.trim();
        if (!given.key || !isAsks(asks) || !label) return { result: refuse('key, asks and label') };
        if (label.startsWith('?') ? !KINDS.includes(label) : !isPersonName(label)) return { result: refuse(`"${label}" is not a person's name`) };
        note = null;
        const step = await locked(context, 'person', () => record(settings, { ...given, asks, label }));
        if (isRefusal(step)) return { result: step };
        shown = null;
        // From here on the answer is kept: what fails now stays pending and is done later.
        const failed = await locked(context, 'person', () => writeAnswer(step.answer));
        if (failed) note = { kind: 'full' };
        return { result: null, ...(failed ? {} : { after: passing(step) }) };
      });
    },
    undo(at: string) {
      return inTurn<Refusal | null>(async () => {
        const settings = await settingsNow(context);
        if (isRefusal(settings)) return { result: settings };
        const unfinished = await finish();
        if (unfinished) return { result: unfinished };
        const step = await locked(context, 'person', async () => {
          const library = await context.voices.library();
          const last = library.last;
          if (!last || last.at !== at) return nothing();
          const next = await unplace(library, settings, last);
          const undo: Step = { kind: 'undo', of: last };
          if ((await context.voices.saveLibrary({ ...next, last: null, pending: [...next.pending, undo] })) === 'disk-full') return full();
          context.voices.forgetRead();
          return undo;
        });
        if (isRefusal(step) || step.kind !== 'undo') return { result: isRefusal(step) ? step : nothing() };
        note = null;
        shown = { key: step.of.key, asks: step.of.asks };
        const failed = await locked(context, 'person', () => unwrite(step.of));
        if (failed) note = { kind: 'full' };
        return { result: null, ...(failed ? {} : { after: passing(step) }) };
      });
    },
    async audio(key: string) {
      const [id] = key.split('@') as [string];
      const at = await found(id);
      const one = at && (await context.meetings.candidatesIn(at.folder, at.meeting)).find((candidate) => candidate.key === key);
      if (one) await context.meetings.cutClip(one);
      return (one && (await context.voices.sample(one.clip))) || refuse('no such utterance', 'not-found');
    },
    async sample(clip: string) {
      return (await context.voices.sample(clip)) ?? refuse('no such sample', 'not-found');
    },
  };
}

export type Ears = ReturnType<typeof ears>;
