import { heardIn } from './ports/meetings/sound.ts';
import type { Recording as Recorder } from './day.ts';
import type { openWorld } from './world.ts';

type World = Awaited<ReturnType<typeof openWorld>>;
type OnDisk = { folder: string; meeting: { id: string; status: string; app: string; tracks: Record<string, { file: string }[]> } };

const text = (bytes: Uint8Array | null) => (bytes ? new TextDecoder().decode(bytes) : '');

/** Read from the folders themselves, never through the code that is judged. */
export async function meetingsOnDisk({ files, data }: World): Promise<OnDisk[]> {
  const out: OnDisk[] = [];
  for (const area of await files.list(`${data}/meetings`)) {
    for (const { name, kind } of await files.list(`${data}/meetings/${area.name}`)) {
      const folder = `${data}/meetings/${area.name}/${name}`;
      const json = kind === 'folder' ? text(await files.read(`${folder}/meeting.json`)) : '';
      if (json.startsWith('{') && json.trimEnd().endsWith('}')) out.push({ folder, meeting: JSON.parse(json) });
    }
  }
  return out;
}

/** With nothing left pending the texts are what the voices give, and the first number is what counting them gives. */
async function names(world: World, all: OnDisk[]) {
  const { app, files, data, settings } = world;
  // While somebody holds the lock, or a change is half done, the texts may lag.
  if ((await files.list(data)).some(({ name }) => name === 'lock')) return [];
  if (JSON.parse(text(await files.read(`${data}/voices.json`)) || '{"pending":[]}').pending.length) return [];
  const read = await settings.read();
  if (read.state !== 'right') return [];
  const found: string[] = [];
  const again = await app.meetings.relabelAll();
  if (again !== 0) found.push(`naming every meeting again changes ${JSON.stringify(again)}`);
  const lines = { named: 0, all: 0 };
  for (const { folder, meeting } of all) {
    if (meeting.status !== 'done') continue;
    for (const line of text(await files.read(`${folder}/Transcript.jsonl`)).split('\n').filter(Boolean)) {
      const { track, speaker } = JSON.parse(line);
      if (track === 'mic' || speaker === read.settings.you) continue;
      lines.all++;
      if (!/^Speaker \d+$/.test(speaker)) lines.named++;
    }
  }
  const screen = await app.screens.ears();
  if ('refused' in screen) found.push(`Ears refuses: ${screen.refused}`);
  else if (screen.lines.named !== lines.named || screen.lines.all !== lines.all) found.push(`Ears counts ${screen.lines.named} of ${screen.lines.all} lines, the transcripts ${lines.named} of ${lines.all}`);
  return found;
}

/** What has to hold after every move. */
export async function broken(world: World, recorder: Recorder, deleted: Set<string>): Promise<string[]> {
  const found: string[] = [];
  const all = await meetingsOnDisk(world);
  for (const said of recorder.spoken) {
    if (recorder.dropped.has(said.meeting) || deleted.has(said.meeting)) continue;
    const one = all.find(({ meeting }) => meeting.id === said.meeting);
    if (!one) {
      found.push(`the meeting with "${said.text}" is gone`);
      continue;
    }
    let kept = one.meeting.status === 'done' && text(await world.files.read(`${one.folder}/Transcript.jsonl`)).includes(said.text);
    if (one.meeting.status !== 'done') {
      for (const { file } of Object.values(one.meeting.tracks).flat()) kept ||= !!(await heardIn(world.files, `${one.folder}/${file}`))?.sentences.some((sentence) => sentence.text === said.text);
    }
    if (!kept) found.push(`"${said.text}" is nowhere (${one.meeting.status})`);
  }
  for (const { folder, meeting } of all) {
    if (meeting.status === 'recording' && meeting.app !== 'manual' && recorder.alive && !recorder.automaticAllowed) found.push(`recorded though not allowed: ${folder}`);
    const sound = meeting.status === 'done' ? (await world.files.list(folder)).filter(({ name }) => /\.(caf|wav)$/.test(name)) : [];
    if (sound.length) found.push(`done and still with sound: ${folder}`);
  }
  const listed = (await world.app.screens.meetings()).map(({ id }) => id).sort();
  const there = all.map(({ meeting }) => meeting.id).sort();
  if (listed.join() !== there.join()) found.push(`the list shows ${listed.length} meetings and the folders hold ${there.length}`);
  return [...found, ...(await names(world, all))];
}
