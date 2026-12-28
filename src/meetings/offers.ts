import { handOver, importFile } from './use-cases/handover.ts';
import { deleteMeeting, markAbsent, moveMeeting, nameSpeaker, nameVoice } from './use-cases/changes.ts';
import { byId, meetingsNow, type Context } from './use-cases/context.ts';
import { areas, busy, forgetCuts, listed, one, rows, sentence, show, status, type Cuts } from './use-cases/looking.ts';
import { askApp } from './use-cases/asking.ts';
import { changeSetting, openSettings, saveNames, settingsWindow } from './use-cases/settings.ts';
import { relabelAll, untitle, type Changed } from './use-cases/texts.ts';
import { candidatesIn, cutClip, keepClips, tidy } from './use-cases/tidy.ts';
import { transcribe } from './use-cases/transcribe.ts';
import { standingCopy } from './domain/copies.ts';

export type { Context };
export type { Meeting, Utterance } from './domain/meeting.ts';
export { answeredIn, goodSample, type Candidate } from './domain/clips.ts';
export { drawnKey } from './domain/draw.ts';
export { minutesOf, baseName } from './domain/transcript.ts';
export { locked, settingsNow } from './use-cases/context.ts';

/** All that the doors and other areas do with meetings. */
export function meetingsOf(context: Context) {
  const cuts: Cuts = new Map();
  return {
    busy: () => busy(context),
    listed: () => listed(context),
    rows: () => rows(context),
    one: (id: string) => one(context, id),
    areas: () => areas(context),
    status: () => status(context),
    settingsWindow: () => settingsWindow(context),
    changeSetting: (version: string, change: unknown) => changeSetting(context, version, change),
    saveNames: (version: string, text: string) => saveNames(context, version, text),
    openSettings: () => openSettings(context),
    askApp: (ask: string, area: string) => askApp(context, ask, area),
    show: (id: string, what: string) => show(context, id, what),
    sentence: (id: string, track: string, start: number, end: number) => sentence(context, cuts, id, track, start, end),
    byId: (id: string) => byId(context, id),
    all: () => meetingsNow(context),
    transcribe: (folder: string) => transcribe(context, folder),
    handOver: (folder: string) => handOver(context, folder),
    importFile: (file: string, given: { area: string | null; title: string | null }) => importFile(context, file, given),
    nameSpeaker: (folder: string, speaker: string, name: string) => nameSpeaker(context, folder, speaker, name),
    nameVoice: (folder: string, voice: string, name: string) => nameVoice(context, folder, voice, name),
    markAbsent: (folder: string, name: string) => markAbsent(context, folder, name),
    async delete(folder: string) {
      const meeting = await context.store.read(folder);
      const result = await deleteMeeting(context, folder);
      if (typeof result === 'string' && result.startsWith('deleted') && meeting !== 'gone' && !('damaged' in meeting)) forgetCuts(cuts, meeting.id);
      return result;
    },
    move: (folder: string, area: string) => moveMeeting(context, folder, area),
    untitle: (settings: Parameters<typeof untitle>[1], folder: string, name: string) => untitle(context, settings, folder, name),
    /** The copies a change could not reach or would not write over, each as a sentence. */
    async standing() {
      const left = (await context.copies.takeLeft()).map(standingCopy);
      return [...new Set([...left, ...(await meetingsNow(context)).flatMap(({ meeting }) => (meeting.copyError ? [meeting.copyError] : []))])];
    },
    relabelAll: (told?: Changed) => relabelAll(context, undefined, told),
    tidy: () => tidy(context),
    candidatesIn: (folder: string, meeting: Parameters<typeof candidatesIn>[2]) => candidatesIn(context, folder, meeting),
    cutClip: (candidate: Parameters<typeof cutClip>[1]) => cutClip(context, candidate),
    keepClips: (folder: string, meeting: Parameters<typeof keepClips>[2]) => keepClips(context, folder, meeting),
  };
}

export type Meetings = ReturnType<typeof meetingsOf>;
