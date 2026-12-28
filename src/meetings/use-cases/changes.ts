import { isAreaName, isPersonName, isUnnamed } from '../../shared/domain/names.ts';
import { refuse, type Refusal } from '../../shared/domain/result.ts';
import type { Track } from '../../shared/domain/voice.ts';
import { answersAbout, dropMeeting, dropMeetingOf, localVoice, placeShare } from '../../voices/offers.ts';
import type { Meeting } from '../domain/meeting.ts';
import { diskFull, isRefusal, learns, locked, meetingAt, saveMeeting, settingsNow, type Context } from './context.ts';
import { relabelAll, syncCopy } from './texts.ts';
import { changedCopy, standingCopy } from '../domain/copies.ts';

/** A later change of a person stands: the last answer about this meeting is not taken back any more. */
async function forgetLast({ voices }: Context, meeting: string) {
  const library = await voices.library();
  if (library.last?.meeting !== meeting) return null;
  if ((await voices.saveLibrary({ ...library, last: null })) === 'disk-full') return diskFull();
  voices.forgetRead();
  return null;
}

/** What was answered about a voice takes the name it is given now. */
async function renameAbout({ voices }: Context, meeting: Meeting, voice: string, name: string) {
  const answers = await voices.answers();
  const about = new Set(answersAbout(answers, meeting).filter((one) => localVoice(one) === voice && one.label !== name));
  if (!about.size) return null;
  if ((await voices.saveAnswers(answers.map((one) => (about.has(one) ? { ...one, label: name, about: 'voice' as const } : one)))) === 'disk-full') return diskFull();
  voices.forgetRead();
  return null;
}

const speakersList = (speakers: Record<string, unknown>) => Object.keys(speakers).join(', ');

// By the voice, not by its "Speaker N": those numbers move as soon as another voice of the meeting gets a name.
export async function nameVoice(context: Context, folder: string, voice: string, name: string): Promise<number | Refusal> {
  if (!isPersonName(name)) return refuse(`"${name.trim()}" is not a person's name`);
  const settings = await settingsNow(context);
  if (isRefusal(settings)) return settings;
  const given = name.trim();
  const done = await locked(context, 'person', async () => {
    const meeting = await meetingAt(context, folder);
    if (isRefusal(meeting)) return meeting;
    const [track, id] = voice.split(':') as [Track, string];
    const print = (await context.voices.prints(meeting.id)).voices[track]?.[id];
    if (print) {
      // Some areas teach nothing: their people must not start being recognised in other areas' transcripts.
      const to = learns(settings, meeting.area) ? given : null;
      const library = placeShare(await context.voices.library(), settings.you, { meeting: meeting.id, voice, print }, to);
      if ((await context.voices.saveLibrary(library)) === 'disk-full') return diskFull();
      context.voices.forgetRead();
    }
    const kept = await forgetLast(context, meeting.id);
    if (kept) return kept;
    const failed = await renameAbout(context, meeting, voice, given);
    if (failed) return failed;
    meeting.manual = { ...meeting.manual, [voice]: given };
    meeting.absent = (meeting.absent ?? []).filter((one) => one !== given);
    return saveMeeting(context, folder, meeting);
  });
  return done ?? relabelAll(context);
}

export async function nameSpeaker(context: Context, folder: string, speaker: string, name: string) {
  const meeting = await meetingAt(context, folder);
  if (isRefusal(meeting)) return meeting;
  const speakers = meeting.speakers ?? {};
  if (!(speaker in speakers)) return refuse(`no speaker "${speaker}" in this meeting (speakers: ${speakersList(speakers)})`);
  const voice = speakers[speaker];
  if (!voice) return refuse(`"${speaker}" is only a few utterances inside other voices of this meeting: change the person under People`);
  return nameVoice(context, folder, voice, name);
}

/** Naming a voice of the meeting with this name again undoes it. */
export async function markAbsent(context: Context, folder: string, name: string): Promise<number | Refusal> {
  const settings = await settingsNow(context);
  if (isRefusal(settings)) return settings;
  if (name === settings.you) return refuse(`${name} is you: your voice comes from your microphone`);
  if (isUnnamed(name)) return refuse(`"${name}" is not a person's name`);
  const done = await locked(context, 'person', async () => {
    const meeting = await meetingAt(context, folder);
    if (isRefusal(meeting)) return meeting;
    const speakers = meeting.speakers ?? {};
    if (!(name in speakers)) return refuse(`no speaker "${name}" in this meeting (speakers: ${speakersList(speakers)})`);
    const kept = await forgetLast(context, meeting.id);
    if (kept) return kept;
    meeting.absent = [...new Set([...(meeting.absent ?? []), name])];
    meeting.manual = Object.fromEntries(Object.entries(meeting.manual ?? {}).filter(([, one]) => one !== name));
    if ((await context.voices.saveLibrary(dropMeetingOf(await context.voices.library(), meeting.id, name))) === 'disk-full') return diskFull();
    context.voices.forgetRead();
    return saveMeeting(context, folder, meeting);
  });
  return done ?? relabelAll(context, [folder]);
}

/** The folder, the area's copy, the voice prints, the samples and what was answered about them. What was learnt stays. */
export async function deleteMeeting(context: Context, folder: string) {
  return locked(context, 'person', async () => {
    const meeting = await meetingAt(context, folder);
    if (isRefusal(meeting)) return meeting;
    if (meeting.status === 'recording') return refuse('still being recorded');
    let stands = '';
    if (meeting.copy) {
      const taken = await context.copies.take(meeting.copy);
      if (typeof taken === 'object') return refuse(`the copy cannot be removed: ${taken.failed}`);
      if (taken === 'left') stands = ` ${standingCopy(meeting.copy)}`;
      if (taken === 'changed') stands = ` ${changedCopy(meeting.copy)}`;
    }
    if (meeting.id) {
      await context.voices.dropPrints(meeting.id);
      await context.voices.dropSamples(meeting.id);
      const answers = await context.voices.answers();
      const kept = answers.filter((one) => one.meeting !== meeting.id);
      if (kept.length !== answers.length && (await context.voices.saveAnswers(kept)) === 'disk-full') return diskFull();
      context.voices.forgetRead();
    }
    await context.store.remove(folder);
    return `deleted${stands && `.${stands}`}`;
  });
}

export async function moveMeeting(context: Context, folder: string, area: string) {
  if (!isAreaName(area)) return refuse('give the area');
  const settings = await settingsNow(context);
  if (isRefusal(settings)) return settings;
  const done = await locked(context, 'person', async () => {
    const meeting = await meetingAt(context, folder);
    if (isRefusal(meeting)) return meeting;
    if (meeting.status === 'recording' || meeting.status === 'transcribing') return refuse('still being recorded or transcribed');
    if (meeting.area === area) return 'already there' as const;
    const moved = await context.store.move(folder, area);
    if (moved === 'taken') return refuse('that area has a meeting with this name');
    if (moved === 'gone') return refuse('no such meeting', 'not-found');
    meeting.area = area;
    if (!learns(settings, area)) {
      if ((await context.voices.saveLibrary(dropMeeting(await context.voices.library(), meeting.id))) === 'disk-full') return diskFull();
      context.voices.forgetRead();
    }
    await syncCopy(context, settings, moved.folder, meeting);
    return (await saveMeeting(context, moved.folder, meeting)) ?? `moved${meeting.copyError ? `. ${meeting.copyError}` : ''}`;
  });
  // What the meeting taught is gone with it, and other meetings may have had their names from it.
  if (typeof done !== 'string' || !done.startsWith('moved') || learns(settings, area)) return done;
  const named = await relabelAll(context);
  return isRefusal(named) ? named : done;
}

