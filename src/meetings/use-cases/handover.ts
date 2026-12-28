import { isAreaName } from '../../shared/domain/names.ts';
import { refuse } from '../../shared/domain/result.ts';
import type { Meeting } from '../domain/meeting.ts';
import { baseName, stamp } from '../domain/transcript.ts';
import { diskFull, isRefusal, locked, meetingAt, saveMeeting, settingsNow, type Context } from './context.ts';

export const WAITS = 'It waits for the app.';
export const NOT_RUNNING = 'The app does not run: it waits until then.';

const lineOf = async ({ appStatus }: Context) => ((await appStatus.look()).app === 'running' ? WAITS : NOT_RUNNING);

/** A person's "transcribe this": the meeting is handed to the app. */
export async function handOver(context: Context, folder: string) {
  const done = await locked(context, 'person', async () => {
    const meeting = await meetingAt(context, folder);
    if (isRefusal(meeting)) return meeting;
    if (meeting.status === 'done' || meeting.status === 'empty') return 'finished' as const;
    if (meeting.status === 'recording') return refuse('still being recorded');
    if (meeting.status === 'transcribing') return 'waits' as const;
    Object.assign(meeting, { status: 'recorded', attempts: 0, waits: null, error: null });
    return (await saveMeeting(context, folder, meeting)) ?? ('waits' as const);
  });
  if (isRefusal(done)) return done;
  return { line: done === 'finished' ? '' : await lineOf(context) };
}

const DATED = /(\d{4})-(\d{2})-(\d{2})[ _T](\d{2})[-.:](\d{2})[-.:](\d{2})/;

/** A recording with everyone mixed in one track becomes a meeting like a recorded one. */
export async function importFile(context: Context, file: string, { area, title }: { area: string | null; title: string | null }) {
  const settings = await settingsNow(context);
  if (isRefusal(settings)) return settings;
  const place = area ?? (settings.areas.find((one) => !one.learnVoices) ?? settings.areas[0]!).name;
  if (!isAreaName(place)) return refuse('give the area');
  const found = await context.files.info(file);
  if (found?.kind !== 'file') return refuse(`there is no file ${file}`);
  const seconds = await context.sound.seconds(file);
  if (seconds === null) return refuse(`${file} holds no sound that can be read`);

  const named = DATED.exec(baseName(file));
  const [year, month, day, hour, minute, second] = (named ?? []).slice(1).map(Number) as number[];
  const started = named
    ? context.clock.fromLocal({ year: year!, month: month!, day: day!, hour: hour!, minute: minute!, second: second! })
    : new Date(Date.parse(found.changed) - seconds * 1000).toISOString();
  const meeting: Meeting = {
    id: context.ids.next(), started, ended: new Date(Date.parse(started) + seconds * 1000).toISOString(), app: 'import', area: place,
    title, source: file, tracks: { mixed: [{ file: 'Recording.wav', at: 0 }] }, status: 'recording',
  };
  // `recording` until the sound is whole, so that the app does not take it up halfway.
  const made = await context.store.create(place, `${stamp(context.clock.local(started))} - Meeting`, meeting);
  if (made === 'disk-full') return diskFull();
  const converted = await context.sound.convert(file, `${made.folder}/Recording.wav`);
  if (converted !== 'converted') {
    await context.store.remove(made.folder);
    return refuse(converted.failed);
  }
  const unsaved = await saveMeeting(context, made.folder, { ...meeting, status: 'recorded' });
  return unsaved ?? { folder: made.folder, line: await lineOf(context) };
}
