import type { Meeting } from '../domain/meeting.ts';
import { drawLines, drawnKey } from '../domain/draw.ts';
import { answeredIn, candidatesOf, toKeep, type Candidate } from '../domain/clips.ts';
import { silent, VOICE_MODEL } from '../../shared/domain/voice.ts';
import { diskFull, learns, locked, meetingsNow, saveMeeting, isRefusal, settingsNow, meetingAt, type Context } from './context.ts';
import { answersAbout, dropMeeting } from '../../voices/offers.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import { relabelAll, syncCopy } from './texts.ts';
import { soundOf } from './transcribe.ts';

/** What of a meeting can be asked about. */
export async function candidatesIn(context: Context, folder: string, meeting: Meeting): Promise<Candidate[]> {
  if (!meeting.id) return [];
  const prints = await context.voices.printsNow(meeting.id);
  // Only meetings transcribed with the voices of today's model: the others get new voices when transcribed again.
  const current = Object.values(prints.voices).some((track) => Object.values(track).some((one) => one.model === VOICE_MODEL));
  return candidatesOf({ folder, meeting, utterances: await context.store.utterances(folder), pieces: await soundOf(context, folder, meeting), kept: await context.voices.samples(meeting.id), current });
}

export async function cutClip(context: Context, one: Candidate): Promise<'kept' | 'no-sound'> {
  const held = await context.voices.sample(one.clip);
  if (held && !silent(held.length)) return 'kept';
  const cut = await context.sound.cut(one.pieces, one.start, one.end);
  if (typeof cut !== 'object' || !('wav' in cut) || silent(cut.wav.length)) return 'no-sound';
  return (await context.voices.keep(one.clip, cut.wav)) === 'saved' ? 'kept' : 'no-sound';
}

/** Before the recordings go. */
export async function keepClips(context: Context, folder: string, meeting: Meeting) {
  const candidates = await candidatesIn(context, folder, meeting);
  const answers = await context.voices.answersNow();
  const about = new Set(answersAbout(answers, meeting).map((one) => one.voice));
  const drawn = new Set((meeting.checks ?? []).map(({ line }) => line));
  for (const one of [...toKeep(candidates, answers, about), ...candidates.filter((one) => drawn.has(drawnKey(one)))]) await cutClip(context, one);
}

/** For the random checks, while every line can still be heard: from all lines of the others nothing was answered about. */
export async function drawChecks(context: Context, folder: string, meeting: Meeting) {
  const heard = answeredIn(await context.voices.answersNow());
  meeting.checks = drawLines((await candidatesIn(context, folder, meeting)).filter((one) => one.current && one.pieces.length && !heard(one)), context.ids.below);
}

export async function removeSound({ store }: Context, folder: string, meeting: Meeting) {
  const there = await store.recordings(folder);
  let removed = 0;
  for (const { file } of Object.values(meeting.tracks ?? {}).flat()) {
    if (!there.includes(file)) continue;
    await store.removeRecording(folder, file);
    removed++;
  }
  return removed;
}

/** A move that stopped has the folder in its new area and meeting.json in the old one: the folder is right. */
async function takeArea(context: Context, settings: Settings, folder: string) {
  const area = folder.split('/').at(-2)!;
  if (!settings.areas.some(({ name }) => name === area)) return null;
  return locked(context, 'person', async () => {
    const meeting = await meetingAt(context, folder);
    if (isRefusal(meeting) || meeting.area === area) return null;
    meeting.area = area;
    if (!learns(settings, area)) {
      if ((await context.voices.saveLibrary(dropMeeting(await context.voices.library(), meeting.id))) === 'disk-full') return diskFull();
      context.voices.forgetRead();
    }
    return saveMeeting(context, folder, meeting);
  });
}

/**
 * A transcript from before a line said which meeting it is of. Only that is added: no name is worked out anew, so nothing
 * counts as a change of one, and the last answer can still be taken back.
 */
async function sayMeeting(context: Context, folder: string) {
  return locked(context, 'person', async () => {
    const meeting = await meetingAt(context, folder);
    if (isRefusal(meeting) || meeting.status !== 'done' || !meeting.id) return null;
    const said = await context.store.utterances(folder);
    if (said.every((one) => one.meeting === meeting.id)) return null;
    const next = said.map(({ meeting: _, ...one }) => ({ meeting: meeting.id, ...one }));
    return (await context.store.saveLines(folder, next)) === 'disk-full' ? diskFull() : null;
  });
}

/** What a crash left: sound of finished meetings, folders of silent ones, names and copies that no longer follow. */
export async function tidy(context: Context) {
  await context.speech.sweep();
  const settings = await settingsNow(context);
  if (isRefusal(settings)) return settings;
  let removed = 0;
  for (const { folder, meeting } of await meetingsNow(context)) {
    const moved = meeting.area === folder.split('/').at(-2) ? null : await takeArea(context, settings, folder);
    if (moved) return moved;
    if (meeting.status !== 'done' && meeting.status !== 'empty') continue;
    const done = await locked(context, 'person', async () => {
      if (meeting.status === 'empty') {
        await context.store.remove(folder);
        return 1;
      }
      await keepClips(context, folder, meeting);
      return removeSound(context, folder, meeting);
    });
    if (isRefusal(done)) return done;
    removed += done;
  }
  const renamed = await relabelAll(context);
  if (isRefusal(renamed)) return renamed;
  for (const { folder, meeting } of await meetingsNow(context)) {
    const said = meeting.status === 'done' ? await sayMeeting(context, folder) : null;
    if (said) return said;
  }
  const taken = await locked(context, 'person', async () => void (await context.copies.takeLeft()));
  if (isRefusal(taken)) return taken;
  for (const { folder, meeting } of await meetingsNow(context)) {
    if (meeting.status !== 'done') continue;
    const copied = await locked(context, 'person', async () => {
      const now = await meetingAt(context, folder);
      if (isRefusal(now)) return;
      const before = `${now.copy} ${now.copyError}`;
      await syncCopy(context, settings, folder, now);
      if (`${now.copy} ${now.copyError}` !== before) await saveMeeting(context, folder, now);
    });
    if (isRefusal(copied)) return copied;
  }
  return { removed };
}
