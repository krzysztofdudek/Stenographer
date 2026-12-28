import { makeApp } from '../src/app.ts';
import { makePace } from './pace.ts';
import { simulatedAppRequests } from './ports/meetings/app-requests.ts';
import { simulatedAppStatus } from './ports/meetings/app-status.ts';
import { simulatedNotice } from './ports/meetings/notice.ts';
import { simulatedOpener } from './ports/meetings/opener.ts';
import { simulatedQueue } from './ports/meetings/queue.ts';
import { madeSound, simulatedSound, type Sentence } from './ports/meetings/sound.ts';
import { simulatedSpeech, voiceOf } from './ports/meetings/speech.ts';
import { simulatedClock } from './ports/shared/clock.ts';
import { wrappedFiles } from './ports/shared/files.ts';
import { simulatedIds } from './ports/shared/ids.ts';
import { realOnly } from './real-only.ts';

export const said = (who: string, start: number, text = `${who} says something at ${start}.`, more: Partial<Sentence> = {}) => ({ who, start, end: start + 3, text, ...more });

export type Recorded = {
  area?: string;
  app?: string;
  started?: string;
  windows?: string[];
  tracks: Partial<Record<'mic' | 'app' | 'mixed', Sentence[]>>;
};

export { madeSound, voiceOf };
export const pieceName = (track: string, number: number) => `Recording - ${{ mic: 'microphone', app: 'call' }[track] ?? track} ${String(number).padStart(3, '0')}.caf`;

/** The application with invented people around it. */
export async function openWorld({ config = { you: 'Alice' } as unknown } = {}) {
  const pace = makePace({}, 0);
  const clock = simulatedClock();
  const real = realOnly(clock, (files) => wrappedFiles(files, pace));
  const { files, data, root } = real;
  if (config !== null) await files.write(`${root}/config/config.json`, JSON.stringify(config));
  const ids = simulatedIds();
  const notice = simulatedNotice();
  const queue = simulatedQueue();
  const speech = simulatedSpeech({ files, pace, samples: `${data}/samples`, work: `${data}/work` });
  const appStatus = simulatedAppStatus();
  const appRequests = simulatedAppRequests();
  const opener = simulatedOpener(files);
  const app = makeApp({
    clock, files, ids, notice, queue, speech, appStatus, appRequests,
    settings: real.settings, voiceStore: real.voiceStore, sampleStore: real.sampleStore, store: real.store, copies: real.copies,
    sound: simulatedSound(files),
    opener,
  });

  /** Writes what the app would after a meeting. */
  async function record({ area = 'Work', app: program = 'Microsoft Teams', started = clock.now(), windows = [], tracks }: Recorded) {
    const at = clock.local(started);
    const two = (number: number) => String(number).padStart(2, '0');
    const folder = `${data}/meetings/${area}/${at.year}.${two(at.month)}.${two(at.day)} ${two(at.hour)}.${two(at.minute)} - Meeting`;
    const named: Record<string, { file: string; at: number }[]> = {};
    for (const [track, sentences] of Object.entries(tracks)) {
      named[track] = [{ file: pieceName(track, 1), at: 0 }];
      await files.write(`${folder}/${pieceName(track, 1)}`, madeSound({ seconds: 1800, sentences }));
    }
    const ended = new Date(Date.parse(started) + 30 * 60_000).toISOString();
    await files.write(`${folder}/meeting.json`, JSON.stringify({ id: ids.next(), started, ended, app: program, area, tracks: named, windows, status: 'recorded' }));
    return folder;
  }

  const textOf = async (file: string) => new TextDecoder().decode((await files.read(file)) ?? new Uint8Array());
  const lines = async (folder: string) => (await textOf(`${folder}/Transcript.jsonl`)).trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));

  /** Records and transcribes, and gives the folder the meeting then has. */
  async function meeting(given: Recorded) {
    const result = await app.meetings.transcribe(await record(given));
    if ('refused' in result || result.outcome !== 'done') throw new Error(`not transcribed: ${JSON.stringify(result)}`);
    return result.folder!;
  }

  return {
    meeting,
    textOf,
    lines,
    speakers: async (folder: string) => (await lines(folder)).map((one) => one.speaker as string),
    meetingAt: async (folder: string) => JSON.parse(await textOf(`${folder}/meeting.json`)),
    library: async () => JSON.parse(await textOf(`${data}/voices.json`)),
    settings: real.settings, opened: opener.opened, app, root, data, files, ids, clock, pace, notice, queue, speech, appStatus, appRequests, record, close: real.remove };
}
