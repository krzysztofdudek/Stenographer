import { refuse, type Refusal } from '../../shared/domain/result.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import type { MeetingPrints, Track } from '../../shared/domain/voice.ts';
import type { Meeting, Piece } from '../domain/meeting.ts';
import { windowTitle } from '../domain/title.ts';
import { dropMeeting, placeShare } from '../../voices/offers.ts';
import { clockOf, dropEcho, folderName, isNamed, merge, queueMinutes } from '../domain/transcript.ts';
import { diskFull, isRefusal, learns, locked, meetingAt, meetingsNow, saveMeeting, wrongSettings, type Context } from './context.ts';
import { syncCopy, writeText, type Tracks } from './texts.ts';
import { drawChecks, keepClips, removeSound } from './tidy.ts';

const CUT_OFF_MOST = 3;
const FAILED = 'Something went wrong with a transcription';

export type Outcome = 'done' | 'waits' | 'failed' | 'nothing';
export type Transcribed = { outcome: Outcome; why?: string; folder?: string };

async function failed(context: Context, folder: string, why: string): Promise<Transcribed> {
  const written = await locked(context, 'transcription', async () => {
    const now = await meetingAt(context, folder);
    if (isRefusal(now)) return false;
    Object.assign(now, { status: 'failed', waits: null, error: why });
    await saveMeeting(context, folder, now);
    return true;
  });
  if (written !== true) return { outcome: 'nothing' };
  await context.notice.show(FAILED);
  return { outcome: 'failed', why };
}

async function waits(context: Context, folder: string, meeting: Meeting, what: 'models' | 'settings', why: string): Promise<Transcribed | Refusal> {
  Object.assign(meeting, { status: 'recorded', waits: what, error: why });
  return (await saveMeeting(context, folder, meeting)) ?? { outcome: 'waits', why };
}

/** The pieces of each track that are still there, with their full paths. */
export async function soundOf({ store }: Context, folder: string, meeting: Meeting): Promise<Partial<Record<Track, Piece[]>>> {
  const there = await store.recordings(folder);
  const out: Partial<Record<Track, Piece[]>> = {};
  for (const [track, pieces] of Object.entries(meeting.tracks ?? {}) as [Track, Piece[]][]) {
    const found = pieces.filter(({ file }) => there.includes(file)).map(({ file, at }) => ({ file: `${folder}/${file}`, at }));
    if (found.length) out[track] = found;
  }
  return out;
}

async function glossaryOf({ settings, voices }: Context) {
  return [...new Set([...Object.keys((await voices.libraryNow()).people), ...(await settings.glossary())])];
}

/** What was recorded after the meeting ended, while the app waited for the call to come back, is nobody's to write down. */
const untilEnd = (pieces: Piece[], { started, ended }: Meeting) => {
  if (!ended) return pieces;
  const end = (Date.parse(ended) - Date.parse(started)) / 1000;
  return pieces.filter(({ at }) => at < end).map((piece) => ({ ...piece, seconds: end - piece.at }));
};

async function hear(context: Context, settings: Settings, meeting: Meeting, recorded: Partial<Record<Track, Piece[]>>) {
  const tracks: Tracks = {};
  const prints: MeetingPrints = { voices: {}, turns: {} };
  const glossary = await glossaryOf(context);
  for (const [track, pieces] of Object.entries(recorded) as [Track, Piece[]][]) {
    const heard = await context.speech.track(untilEnd(pieces, meeting), { speakers: track === 'mic' ? 'one' : 'many', glossary, languages: settings.languages });
    if ('failed' in heard) return heard;
    tracks[track] = heard.utterances;
    prints.voices[track] = heard.voices;
    if (heard.turns) prints.turns[track] = heard.turns;
  }
  if (tracks.mic && tracks.app) tracks.mic = dropEcho(tracks.mic, tracks.app);
  return { tracks, prints };
}

// The names and the place of now, not of when the models began: both may have changed meanwhile.
async function finish(context: Context, settings: Settings, place: { folder: string }, tracks: Tracks, prints: MeetingPrints): Promise<Transcribed | Refusal> {
  const { folder } = place;
  const meeting = await meetingAt(context, folder);
  if (isRefusal(meeting)) return { outcome: 'nothing' };
  const { voices, clock, store } = context;
  if ((await voices.savePrints(meeting.id, prints)) === 'disk-full') return diskFull();

  let library = dropMeeting(await voices.library(), meeting.id);
  const mine = prints.voices.mic?.['0'];
  // The microphone is the person's own voice for certain.
  if (mine && learns(settings, meeting.area)) library = placeShare(library, settings.you, { meeting: meeting.id, voice: 'mic:0', print: mine }, settings.you);
  if ((await voices.saveLibrary(library)) === 'disk-full') return diskFull();
  voices.forgetRead();

  const said = merge(tracks);
  meeting.manual = {};
  Object.assign(meeting, { waits: null, error: null, transcribed: clock.now(), utterances: said.length });
  if (!said.length) {
    meeting.status = 'empty';
    await syncCopy(context, settings, folder, meeting);
    return (await saveMeeting(context, folder, meeting)) ?? { outcome: 'done', folder };
  }

  const names = [...Object.keys(library.people), ...(await meetingsNow(context)).flatMap((one) => Object.keys(one.meeting.speakers ?? {})), settings.you];
  meeting.title = meeting.title || windowTitle(settings.callPrograms, meeting.app, meeting.windows ?? [], names) || 'Meeting';
  const name = folderName(clock.local(meeting.started), meeting.title);
  let now = folder;
  if (!isNamed(folder, name)) {
    const renamed = await store.rename(folder, name);
    if (renamed === 'gone') return { outcome: 'nothing' };
    now = place.folder = renamed.folder;
  }
  const written = await writeText(context, settings, now, meeting, said);
  if (written === 'gone') return { outcome: 'nothing' };
  if (written === 'disk-full') return refuse('the disk is full', 'refused');
  // Texts, prints and samples first; only then does the sound go.
  await drawChecks(context, now, meeting);
  await keepClips(context, now, meeting);
  meeting.status = 'done';
  const unsaved = await saveMeeting(context, now, meeting);
  if (unsaved) return unsaved;
  await removeSound(context, now, meeting);
  const before = JSON.stringify(meeting);
  await syncCopy(context, settings, now, meeting);
  return (JSON.stringify(meeting) === before ? null : await saveMeeting(context, now, meeting)) ?? { outcome: 'done', folder: now };
}

async function models(context: Context, settings: Settings, meeting: Meeting, place: { folder: string }, recorded: Partial<Record<Track, Piece[]>>): Promise<Transcribed> {
  const heard = await hear(context, settings, meeting, recorded);
  if ('failed' in heard) return failed(context, place.folder, heard.failed);
  const done = await locked(context, 'transcription', () => finish(context, settings, place, heard.tracks, heard.prints));
  if (isRefusal(done)) return failed(context, place.folder, done.refused);
  if (done.outcome === 'done') {
    const meeting = await meetingAt(context, done.folder!);
    if (!isRefusal(meeting)) {
      const at = context.clock.local(meeting.started);
      await context.notice.show(meeting.status === 'empty' ? `Nobody spoke at ${clockOf(at.hour * 3600 + at.minute * 60).slice(0, 5)}: the recording is deleted` : `Ready: ${meeting.title}`);
      if (meeting.status === 'empty') await context.store.remove(done.folder!);
    }
  }
  return done;
}

/** What the app asks for: only it transcribes, one meeting at a time. */
export async function transcribe(context: Context, folder: string): Promise<Transcribed | Refusal> {
  const done = await asked(context, folder);
  // Deleted or moved since the app asked: nothing failed, and the app finds a moved meeting by its id.
  return isRefusal(done) && done.kind === 'not-found' ? { outcome: 'nothing' } : done;
}

async function asked(context: Context, folder: string): Promise<Transcribed | Refusal> {
  const meeting = await meetingAt(context, folder);
  if (isRefusal(meeting)) return meeting;
  if (meeting.status === 'done' || meeting.status === 'empty') return { outcome: 'nothing' };
  if (meeting.status === 'recording') return refuse('still being recorded');
  if (meeting.status === 'transcribing' && (meeting.attempts ?? 0) >= CUT_OFF_MOST) return failed(context, folder, 'transcription cut off three times');

  const read = await context.settings.read();
  if (read.state === 'wrong') return waits(context, folder, meeting, 'settings', wrongSettings(read));
  const recorded = await soundOf(context, folder, meeting);
  if (!Object.keys(recorded).length) return failed(context, folder, 'There is no recording left in the folder (recordings go once the transcript is done).');
  const missing = await context.speech.missing(Object.keys(recorded).some((track) => track !== 'mic') ? 'many' : 'one');
  if (missing.length) return waits(context, folder, meeting, 'models', `the ${missing.join(' and the ')} ${missing.length > 1 ? 'are' : 'is'} missing, run stenographer up`);

  Object.assign(meeting, { status: 'transcribing', waits: null, error: null, attempts: (meeting.attempts ?? 0) + 1 });
  const unsaved = await saveMeeting(context, folder, meeting);
  if (unsaved) return unsaved;
  const job = `transcription-${context.ids.next()}`;
  context.queue.out(job, queueMinutes(meeting));
  const place = { folder };
  try {
    return await models(context, read.settings, meeting, place, recorded);
  } catch (error) {
    await failed(context, place.folder, error instanceof Error ? error.message : String(error));
    throw error;
  } finally {
    context.queue.in(job);
  }
}

