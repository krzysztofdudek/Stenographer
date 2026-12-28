import { isPersonName, isUnnamed } from '../../shared/domain/names.ts';
import { isRefusal, refuse, type Refusal } from '../../shared/domain/result.ts';
import type { MeetingPrints, Track } from '../../shared/domain/voice.ts';
import { locked, settingsNow, type Meeting, type Utterance } from '../../meetings/offers.ts';
import { forgetIn, renameIn, type Library } from '../../voices/offers.ts';
import type { Context } from './context.ts';

type Change = Extract<Library['pending'][number], { kind: 'rename' | 'forget' }>;
type Done = { samples: number; meetings: number; stands: string[] };

const full = () => refuse('the disk is full');
const notAName = (name: string) => refuse(`"${name}" is not a person's name`);
const isYou = (name: string) => refuse(`${name} is you: your voice comes from your microphone`);

async function renameAnswers({ voices }: Context, from: string, to: string): Promise<number | Refusal> {
  const answers = await voices.answers();
  let samples = 0;
  // The guess moves too, or the measure comparing the two would count every renamed person as a miss.
  const next = answers.map((one) => {
    if (one.label === from) samples++;
    return { ...one, ...(one.label === from ? { label: to, was: one.was ?? from } : {}), ...(one.guess === from ? { guess: to } : {}) };
  });
  return (await voices.saveAnswers(next)) === 'disk-full' ? full() : samples;
}

/** Their answers and samples, and the prints of their voices in every meeting. */
async function dropTheirs({ voices, store, meetings }: Context, name: string): Promise<number | Refusal> {
  let samples = 0;
  const drop = async (clip: string) => {
    if (!(await voices.sample(clip))) return;
    await voices.dropSample(clip);
    samples++;
  };
  const answers = await voices.answers();
  for (const one of answers) if (one.label === name) await drop(one.clip);
  const kept = answers.filter((one) => one.label !== name).map((one) => (one.guess === name ? { ...one, guess: '' } : one));
  if ((await voices.saveAnswers(kept)) === 'disk-full') return full();

  for (const { folder, meeting } of await meetings.all()) {
    const utterances = await store.utterances(folder);
    for (const one of utterances) if (one.speaker === name) await drop(`${meeting.id}/${one.start.toFixed(2)}-${one.end.toFixed(2)}.wav`);
    const prints = await voices.prints(meeting.id);
    if (without(prints, meeting, utterances, name) && (await voices.savePrints(meeting.id, prints)) === 'disk-full') return full();
  }
  return samples;
}

function without(prints: MeetingPrints, meeting: Meeting, utterances: Utterance[], name: string) {
  const theirs = new Set(Object.entries(meeting.manual ?? {}).filter(([, one]) => one === name).map(([voice]) => voice));
  const named = meeting.speakers?.[name];
  if (named) theirs.add(named);
  for (const voice of new Set(utterances.map((one) => one.voice))) {
    const all = utterances.filter((one) => one.voice === voice);
    if (all.filter((one) => one.speaker === name).length * 2 > all.length) theirs.add(voice);
  }
  let changed = false;
  for (const voice of theirs) {
    const [track, id] = voice.split(':') as [Track, string];
    if (prints.voices[track]?.[id]) changed = delete prints.voices[track]![id];
  }
  for (const one of utterances) {
    const turns = prints.turns[one.track]?.prints;
    if (one.speaker === name && turns?.[one.start.toFixed(2)]) changed = delete turns[one.start.toFixed(2)];
  }
  return changed;
}

async function renameInMeetings(context: Context, from: string, to: string | null) {
  for (const { folder } of await context.meetings.all()) {
    const done = await locked(context, 'person', async () => {
      const meeting = await context.store.read(folder);
      if (meeting === 'gone' || 'damaged' in meeting) return null;
      const names = [...Object.values(meeting.manual ?? {}), ...(meeting.absent ?? [])];
      if (!names.includes(from)) return null;
      meeting.manual = Object.fromEntries(Object.entries(meeting.manual ?? {}).flatMap(([voice, one]) => (one !== from ? [[voice, one]] : to ? [[voice, to]] : [])));
      meeting.absent = (meeting.absent ?? []).flatMap((one) => (one !== from ? [one] : to ? [to] : []));
      return (await context.store.save(folder, meeting)) === 'disk-full' ? full() : null;
    });
    if (isRefusal(done)) return done;
  }
  return null;
}

/** Everything a renaming or forgetting still has to reach; done again after a stop, it finds less to do. */
async function carryOut(context: Context, change: Change): Promise<Done | Refusal> {
  const from = change.kind === 'rename' ? change.from : change.name;
  const to = change.kind === 'rename' ? change.to : null;
  const samples = await locked(context, 'person', () => (to ? renameAnswers(context, from, to) : dropTheirs(context, from)));
  if (isRefusal(samples)) return samples;
  context.voices.forgetRead();
  const failed = await renameInMeetings(context, from, to);
  if (failed) return failed;
  if (!to) {
    const settings = await settingsNow(context);
    if (isRefusal(settings)) return settings;
    for (const { folder } of await context.meetings.all()) {
      const done = await locked(context, 'person', () => context.meetings.untitle(settings, folder, from));
      if (isRefusal(done)) return done;
    }
  }
  const meetings = await context.meetings.relabelAll();
  if (isRefusal(meetings)) return meetings;
  const cleared = await locked(context, 'person', async () => {
    const library = await context.voices.library();
    library.pending = library.pending.filter((one) => JSON.stringify(one) !== JSON.stringify(change));
    return (await context.voices.saveLibrary(library)) === 'disk-full' ? full() : null;
  });
  if (cleared) return cleared;
  const stands = await locked(context, 'person', () => context.meetings.standing());
  return isRefusal(stands) ? stands : { samples, meetings, stands };
}

async function begin(context: Context, change: Change, apply: (library: Library) => Library) {
  return locked(context, 'person', async () => {
    const library = apply(await context.voices.library());
    library.pending = [...library.pending, change];
    // Nothing from before a renaming or forgetting is taken back; a forgotten print must not stay in `last`.
    library.last = null;
    const saved = await context.voices.saveLibrary(library);
    context.voices.forgetRead();
    return saved === 'disk-full' ? full() : null;
  });
}

/** When `to` is someone already, the two are one person from now on. */
export async function renamePerson(context: Context, from: string, to: string) {
  if (!isPersonName(from)) return notAName(from.trim());
  if (!isPersonName(to)) return notAName(to.trim());
  const [old, next] = [from.trim(), to.trim()];
  if (old === next) return { merged: false, samples: 0, meetings: 0, stands: [] };
  const settings = await settingsNow(context);
  if (isRefusal(settings)) return settings;
  if (old === settings.you) return isYou(old);
  const merged = !!(await context.voices.library()).people[next] || next === settings.you || (await context.meetings.all()).some(({ meeting }) => !isUnnamed(next) && next in (meeting.speakers ?? {}));
  const change: Change = { kind: 'rename', from: old, to: next };
  const begun = await begin(context, change, (library) => renameIn(library, settings.you, old, next));
  if (begun) return begun;
  const done = await carryOut(context, change);
  return isRefusal(done) ? done : { merged, ...done };
}

export async function forgetPerson(context: Context, name: string) {
  if (!isPersonName(name)) return notAName(name.trim());
  const given = name.trim();
  const settings = await settingsNow(context);
  if (isRefusal(settings)) return settings;
  if (given === settings.you) return isYou(given);
  const change: Change = { kind: 'forget', name: given };
  const begun = await begin(context, change, (library) => forgetIn(library, given));
  return begun ?? carryOut(context, change);
}

/** What a stop left unfinished. */
export async function finishChanges(context: Context) {
  for (const change of (await context.voices.library()).pending.filter((one) => one.kind === 'rename' || one.kind === 'forget')) {
    const done = await carryOut(context, change);
    if (isRefusal(done)) return done;
  }
  return null;
}
