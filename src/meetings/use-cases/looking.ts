import { refuse } from '../../shared/domain/result.ts';
import type { Track } from '../../shared/domain/voice.ts';
import { whyBusy } from '../domain/busy.ts';
import type { Meeting } from '../domain/meeting.ts';
import { byId, isRefusal, meetingsNow, settingsNow, type Context } from './context.ts';
import { soundOf } from './transcribe.ts';

export async function busy({ appStatus, store, files, clock }: Context) {
  const seen = await appStatus.look();
  const written = [];
  if (seen.app === 'running') {
    for (const { folder, meeting } of await store.list()) {
      const found = await files.info(`${folder}/meeting.json`);
      if (!found) continue;
      const one = 'damaged' in meeting ? { status: 'recording' } : meeting;
      written.push({ status: one.status, attempts: 'attempts' in one ? one.attempts : 0, changed: found.changed });
    }
  }
  return whyBusy(seen, clock.now(), written);
}

export async function listed({ store }: Context) {
  const all = await store.list();
  const started = (one: (typeof all)[number]) => ('damaged' in one.meeting ? '' : one.meeting.started);
  return all.sort((a, b) => started(b).localeCompare(started(a)));
}

const hasSound = async (context: Context, folder: string, meeting: Meeting) => Object.keys(await soundOf(context, folder, meeting)).length > 0;

export async function rows(context: Context) {
  const out = [];
  for (const { folder, meeting } of await meetingsNow(context)) out.push({ folder, meeting, audio: await hasSound(context, folder, meeting) });
  return out;
}

export async function one(context: Context, id: string) {
  const found = await byId(context, id);
  if (isRefusal(found)) return found;
  return { ...found, audio: await hasSound(context, found.folder, found.meeting), utterances: await context.store.utterances(found.folder) };
}

/** The areas that hold a meeting, one that cannot be read included. */
export async function heldAreas({ store }: Context) {
  return [...new Set((await store.list()).map(({ folder }) => folder.split('/').at(-2)!))];
}

/** Every area of the settings and every area that holds a meeting. */
export async function areas(context: Context) {
  const settings = await settingsNow(context);
  if (isRefusal(settings)) return settings;
  return { you: settings.you, settings: settings.areas, folders: await heldAreas(context) };
}

export async function status({ appStatus, appRequests, clock }: Context) {
  const seen = await appStatus.look();
  return { status: seen.app === 'unknown' ? null : seen.status, now: clock.now(), asks: appRequests.own() };
}

export async function show(context: Context, id: string, what: string) {
  const found = await byId(context, id);
  if (isRefusal(found)) return found;
  const shown = what === 'transcript' ? await context.opener.open(`${found.folder}/Transcript.md`) : await context.opener.reveal(found.folder);
  return shown === 'opened' ? null : refuse(shown === 'not-there' ? 'it is not there' : shown.failed);
}

const CUTS_KEPT = 8;

/** The last cuts of this run: one press of play asks for several ranges of the same sound. */
export type Cuts = Map<string, ReturnType<Context['sound']['cut']>>;

export function forgetCuts(cuts: Cuts, id: string) {
  for (const key of cuts.keys()) if (key.startsWith(`${id} `)) cuts.delete(key);
}

export async function sentence(context: Context, cuts: Cuts, id: string, track: string, start: number, end: number) {
  const gone = () => refuse('the recording is gone', 'not-found');
  const found = await byId(context, id);
  if (isRefusal(found)) {
    forgetCuts(cuts, id);
    return gone();
  }
  const pieces = (await soundOf(context, found.folder, found.meeting))[track as Track];
  if (!pieces || !Number.isFinite(start) || !(end > start)) return gone();
  const key = `${id} ${track} ${start} ${end}`;
  const asked = cuts.get(key) ?? context.sound.cut(pieces, start, end);
  cuts.delete(key);
  cuts.set(key, asked);
  if (cuts.size > CUTS_KEPT) cuts.delete(cuts.keys().next().value!);
  const cut = await asked;
  if (typeof cut === 'object' && 'wav' in cut) return cut.wav;
  cuts.delete(key);
  return gone();
}
