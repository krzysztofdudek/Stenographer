import { isRefusal, refuse, type Refusal } from '../../shared/domain/result.ts';
import type { Settings, SettingsRead } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Files } from '../../shared/ports/files.ts';
import type { Ids } from '../../shared/ports/ids.ts';
import type { SettingsSource } from '../../shared/ports/settings.ts';
import type { Voices } from '../../voices/offers.ts';
import type { Meeting } from '../domain/meeting.ts';
import type { AppRequests } from '../ports/app-requests.ts';
import type { AppStatus } from '../ports/app-status.ts';
import type { Copies } from '../ports/copies.ts';
import type { MeetingStore } from '../ports/meeting-store.ts';
import type { Notice } from '../ports/notice.ts';
import type { Opener } from '../ports/opener.ts';
import type { Queue } from '../ports/queue.ts';
import type { Sound } from '../ports/sound.ts';
import type { Speech } from '../ports/speech.ts';

export type Context = {
  clock: Clock; ids: Ids; files: Files; settings: SettingsSource; voices: Voices;
  store: MeetingStore; copies: Copies; speech: Speech; sound: Sound; notice: Notice; opener: Opener; queue: Queue; appStatus: AppStatus; appRequests: AppRequests;
};

export const wrongSettings = (read: SettingsRead & { state: 'wrong' }) => (read.key === 'file' ? 'config.json cannot be read' : `config.json: ${read.key}: ${read.why}`);

export async function settingsNow({ settings }: Pick<Context, 'settings'>): Promise<Settings | Refusal> {
  const read = await settings.read();
  return read.state === 'right' ? read.settings : refuse(wrongSettings(read));
}

export async function locked<T>({ files }: Pick<Context, 'files'>, who: 'person' | 'transcription', change: () => Promise<T>): Promise<T | Refusal> {
  const lock = await files.lock(who);
  if (lock === 'busy') return refuse('another change is being made; try again');
  try {
    return await change();
  } finally {
    await lock.release();
  }
}

export const noMeeting = () => refuse('no such meeting', 'not-found');
export const diskFull = () => refuse('the disk is full');

export async function meetingAt({ store }: Pick<Context, 'store'>, folder: string): Promise<Meeting | Refusal> {
  const read = await store.read(folder);
  if (read === 'gone') return noMeeting();
  return 'damaged' in read ? refuse(read.damaged) : read;
}

/** The meetings that can be read, newest first. */
export async function meetingsNow({ store }: Pick<Context, 'store'>): Promise<{ folder: string; meeting: Meeting }[]> {
  const all = (await store.list()).flatMap(({ folder, meeting }) => ('damaged' in meeting ? [] : [{ folder, meeting }]));
  return all.sort((a, b) => b.meeting.started.localeCompare(a.meeting.started));
}

export async function byId(context: Pick<Context, 'store'>, id: string) {
  const found = (await meetingsNow(context)).find(({ meeting }) => meeting.id === id);
  return found ?? noMeeting();
}

export const learns = (settings: Settings, area: string) => settings.areas.find(({ name }) => name === area)?.learnVoices !== false;

export async function saveMeeting({ store }: Pick<Context, 'store'>, folder: string, meeting: Meeting) {
  const saved = await store.save(folder, meeting);
  if (saved === 'disk-full') return diskFull();
  return saved === 'gone' ? noMeeting() : null;
}

export { isRefusal };
