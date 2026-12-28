import type { Refusal } from '../../shared/domain/result.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import type { Track } from '../../shared/domain/voice.ts';
import { baseName, folderName, isNamed, markdown, speakersOf, utterancesOf, type Raw } from '../domain/transcript.ts';
import { changedCopy, standingCopy } from '../domain/copies.ts';
import { isOnly, withoutNamed } from '../domain/title.ts';
import { keptFrom, namesOf, peopleOf, speakersOfEach } from '../../voices/offers.ts';
import type { Meeting, Utterance } from '../domain/meeting.ts';
import { diskFull, isRefusal, locked, meetingAt, meetingsNow, saveMeeting, settingsNow, type Context } from './context.ts';

/** Keeps the area's copy where the meeting and the settings now say, and notes why it could not. */
export async function syncCopy({ copies }: Context, settings: Settings, folder: string, meeting: Meeting) {
  const areaFolder = settings.areas.find(({ name }) => name === meeting.area)?.folder;
  if (meeting.status !== 'done' || !areaFolder) {
    if (!meeting.copy) return;
    const copy = meeting.copy;
    const taken = await copies.take(copy);
    if (typeof taken === 'object') meeting.copyError = taken.failed;
    else if (taken === 'changed') [meeting.copy, meeting.copyError] = [null, changedCopy(copy)];
    else [meeting.copy, meeting.copyError] = [null, taken === 'left' ? standingCopy(copy) : null];
    return;
  }
  const put = await copies.put(folder, areaFolder, baseName(folder), meeting.copy ?? null);
  if ('failed' in put) meeting.copyError = put.failed;
  else if ('changed' in put) [meeting.copy, meeting.copyError] = [put.changed, changedCopy(put.changed)];
  else [meeting.copy, meeting.copyError] = [put.copy, put.stands ?? null];
}

export async function namingOf({ voices }: Context, settings: Settings, meeting: Meeting) {
  const [{ library, prints }, answers] = [await voices.voicesNow(meeting.id), await voices.answersNow()];
  return {
    you: settings.you,
    people: peopleOf(library, settings.you),
    prints,
    manual: meeting.manual ?? {},
    absent: meeting.absent ?? [],
    not: keptFrom(answers, meeting),
    heard: answers.filter((one) => one.meeting === meeting.id && !one.label.startsWith('?')),
  };
}

/** The texts from utterances that already carry their voices, and who speaks in the meeting. */
export async function writeText(context: Context, settings: Settings, folder: string, meeting: Meeting, said: Omit<Utterance, 'i' | 'at' | 'speaker' | 'author'>[]) {
  const naming = await namingOf(context, settings, meeting);
  const utterances = utterancesOf(meeting.started, speakersOfEach(said, naming));
  meeting.speakers = speakersOf(utterances, namesOf(said, naming));
  const saved = await context.store.saveText(folder, markdown(meeting, context.clock.local(meeting.started), utterances, settings.you), utterances);
  return saved === 'saved' ? utterances : saved;
}

/** Names a meeting again from its voices and the library, without the models. */
export type Changed = (before: Utterance[], after: Utterance[]) => void;

async function relabel(context: Context, settings: Settings, folder: string, told?: Changed): Promise<boolean | Refusal> {
  const meeting = await meetingAt(context, folder);
  if (isRefusal(meeting) || meeting.status !== 'done') return false;
  const said = await context.store.utterances(folder);
  if (!said.length || !said[0]!.voice) return false;
  const naming = await namingOf(context, settings, meeting);
  const next = speakersOfEach(said, naming);
  const named = (list: { speaker: string; author: string }[]) => list.map((one) => `${one.speaker}|${one.author}`).join();
  const listed = (speakers: Record<string, string | null>) => JSON.stringify(Object.entries(speakers).sort());
  // A stop may have left the texts new and meeting.json old.
  if (named(next) === named(said) && listed(speakersOf(next, namesOf(said, naming))) === listed(meeting.speakers ?? {})) return false;
  const written = await writeText(context, settings, folder, meeting, said);
  if (written === 'disk-full') return diskFull();
  if (written === 'gone') return false;
  told?.(said, written);
  await syncCopy(context, settings, folder, meeting);
  return (await saveMeeting(context, folder, meeting)) ?? true;
}

/** Each meeting in its own hold of the lock. Gives how many changed. */
export async function relabelAll(context: Context, folders?: string[], told?: Changed): Promise<number | Refusal> {
  const settings = await settingsNow(context);
  if (isRefusal(settings)) return settings;
  let changed = 0;
  for (const folder of folders ?? (await meetingsNow(context)).map((one) => one.folder)) {
    const done = await locked(context, 'person', () => relabel(context, settings, folder, told));
    if (isRefusal(done)) return done;
    if (done) changed++;
  }
  return changed;
}

export type Tracks = Partial<Record<Track, Raw[]>>;
/**
 * Takes a forgotten person's name out of a meeting's title, folder and copy. A title which holds more than the name stays.
 * The meeting is saved last, so that a stop on the way leaves it to be done again.
 */
export async function untitle(context: Context, settings: Settings, folder: string, name: string) {
  const meeting = await meetingAt(context, folder);
  if (isRefusal(meeting)) return null;
  const windows = withoutNamed(settings.callPrograms, meeting.windows ?? [], name);
  const titled = isOnly(meeting.title, name);
  if (!titled && windows.length === (meeting.windows ?? []).length) return null;
  if (meeting.windows) meeting.windows = windows;
  if (!titled) return saveMeeting(context, folder, meeting);
  meeting.title = 'Meeting';
  const title = folderName(context.clock.local(meeting.started), meeting.title);
  let now = folder;
  if (!isNamed(folder, title)) {
    const renamed = await context.store.rename(folder, title);
    if (renamed === 'gone') return null;
    now = renamed.folder;
  }
  const said = meeting.status === 'done' ? await context.store.utterances(now) : [];
  if (said.length && (await writeText(context, settings, now, meeting, said)) === 'disk-full') return diskFull();
  await syncCopy(context, settings, now, meeting);
  return saveMeeting(context, now, meeting);
}
