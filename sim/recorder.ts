import type { Ask } from '../src/meetings/ports/app-requests.ts';
import type { Status } from '../src/meetings/ports/app-status.ts';
import { madeSound, type Sentence } from './ports/meetings/sound.ts';
import { pieceName, type openWorld } from './world.ts';

// What app/rules does, as the world needs it: the numbers are the design's.
const QUIET_MS = 20_000;
const SHORTEST_CALL_MS = 30_000;
const PIECE_MS = 300_000;
const RETRY_MS = 300_000;

type World = Awaited<ReturnType<typeof openWorld>>;
type Track = 'mic' | 'app';
type Said = Omit<Sentence, 'start' | 'end'>;
type Recording = {
  id: string; folder: string; area: string; manual: boolean; started: number; lastHeard: number; pieceStarted: number; number: number;
  tracks: Record<Track, { file: string; at: number }[]>; heard: Record<Track, Sentence[]>; windows: string[];
};

export type Permission = 'microphone' | 'accessibility';
export type Spoken = { meeting: string; text: string };

export function simulatedRecorder(world: World, { setupDone = true, you = 'Alice', program = { name: 'Microsoft Teams', area: 'Work' } } = {}) {
  const { app, clock, files, ids, data } = world;
  const now = () => Date.parse(clock.now());
  const iso = (ms: number) => new Date(ms).toISOString();
  const refused = new Set<Permission>();
  const spoken: Spoken[] = [];
  const dropped = new Set<string>();
  const retry = new Map<string, number>();
  const parked = new Set<string>();
  let current: Recording | null = null;
  let done = setupDone;
  let alive = true;
  let inCall = false;
  let title = '';
  let leftAlone = false;
  let pausedUntil: number | null = null;
  let error: string | null = null;
  let running: Promise<void> | null = null;
  let transcribing: string | null = null;
  let changed = true;

  const paused = () => pausedUntil !== null && pausedUntil > now();
  const may = () => done && !refused.has('microphone');

  async function save(one: Recording, ended?: number) {
    const written = await files.write(`${one.folder}/meeting.json`, JSON.stringify({
      id: one.id, started: iso(one.started), ...(ended === undefined ? {} : { ended: iso(ended) }), app: one.manual ? 'manual' : program.name, area: one.area,
      tracks: one.tracks, ...(one.windows.length ? { windows: one.windows } : {}), status: ended === undefined ? 'recording' : 'recorded',
    }));
    if (written === 'disk-full') error = 'the disk is full';
    return written === 'written';
  }

  async function piece(one: Recording, tracks: Track[]) {
    one.number++;
    one.pieceStarted = now();
    for (const track of tracks) {
      const file = pieceName(track, one.number);
      one.heard[track] = [];
      if ((await files.write(`${one.folder}/${file}`, madeSound({ seconds: 0, sentences: [] }))) === 'written') one.tracks[track].push({ file, at: (now() - one.started) / 1000 });
    }
    await save(one);
  }

  async function begin(area: string, manual: boolean) {
    const at = clock.local(clock.now());
    const two = (number: number) => String(number).padStart(2, '0');
    const name = `${at.year}.${two(at.month)}.${two(at.day)} ${two(at.hour)}.${two(at.minute)} - Meeting`;
    let folder = `${data}/meetings/${area}/${name}`;
    for (let attempt = 2; await files.info(folder); attempt++) folder = `${data}/meetings/${area}/${name} (${attempt})`;
    const one: Recording = { id: ids.next(), folder, area, manual, started: now(), lastHeard: now(), pieceStarted: now(), number: 0, tracks: { mic: [], app: [] }, heard: { mic: [], app: [] }, windows: !manual && title && !refused.has('accessibility') ? [title] : [] };
    if (!(await save(one))) return;
    current = one;
    await piece(one, ['mic', 'app']);
  }

  async function discard() {
    const one = current!;
    current = null;
    dropped.add(one.id);
    await files.remove(one.folder);
  }

  async function close(keep: boolean) {
    const one = current;
    if (!one) return;
    const ended = one.manual || keep ? now() : one.lastHeard;
    if (!keep && !one.manual && ended - one.started < SHORTEST_CALL_MS) return discard();
    current = null;
    await save(one, ended);
    changed = true;
  }

  /** The app takes one meeting at a time. */
  async function pump() {
    if (running || !changed) return;
    changed = false;
    const all = (await app.meetings.all()).toSorted((a, b) => a.folder.localeCompare(b.folder));
    const next = all.find(({ meeting }) => !parked.has(meeting.id)
      && (meeting.status === 'recorded' || meeting.status === 'transcribing' || (meeting.status === 'failed' && (meeting.attempts ?? 0) < 2 && (retry.get(meeting.id) ?? Infinity) <= now())));
    if (!next) return;
    retry.delete(next.meeting.id);
    transcribing = next.meeting.id;
    running = app.meetings.transcribe(next.folder).then((result) => {
      running = null;
      transcribing = null;
      changed = true;
      if ('refused' in result) parked.add(next.meeting.id);
      else if (result.outcome === 'waits') parked.add(next.meeting.id);
      else if (result.outcome === 'failed') {
        error = 'transcription failed (see the meetings window)';
        retry.set(next.meeting.id, now() + RETRY_MS);
      }
    });
    await settled();
  }

  /** Until the transcription ends, or something it does is held. */
  async function settled() {
    while (running) {
      const held = world.pace.anyReached().then(() => 'held' as const);
      if ((await Promise.race([running, held])) === 'held') return;
      await pump();
    }
  }

  let settingsRead: string | null = null;
  /** As the app does at its start and when the settings file changes: what was left is finished, and a new folder gets the copies. */
  async function readSettings() {
    const read = new TextDecoder().decode((await files.read(`${world.root}/config/config.json`)) ?? new Uint8Array());
    if (read === settingsRead || 'refused' in await app.meetings.areas()) return;
    settingsRead = read;
    changed = true;
    await app.tidy();
  }

  /** Looks at the moment, as the app does every two seconds. */
  async function tick() {
    if (!alive) return;
    await readSettings();
    if (pausedUntil !== null && !paused()) pausedUntil = null;
    if (inCall && current && !current.manual) current.lastHeard = now();
    if (!inCall) leftAlone &&= now() - quietSince < QUIET_MS;
    if (current && !current.manual && !inCall && now() - current.lastHeard >= QUIET_MS) await close(false);
    if (current && now() - current.pieceStarted >= PIECE_MS) await piece(current, ['mic', 'app']);
    if (!current && inCall && !leftAlone && may() && !paused()) {
      const config = await app.meetings.areas();
      if (!('refused' in config)) await begin(program.area, false);
    }
    await pump();
  }

  let quietSince = 0;

  function due(): number {
    const moments = [
      current && !current.manual && !inCall ? current.lastHeard + QUIET_MS : null,
      current ? current.pieceStarted + PIECE_MS : null,
      pausedUntil,
      ...retry.values(),
    ].filter((one): one is number => one !== null && one > now() && Number.isFinite(one));
    return Math.min(Infinity, ...moments);
  }

  return {
    spoken,
    dropped,
    get recording() { return current; },
    get alive() { return alive; },
    get error() { return error; },
    get setupDone() { return done; },
    get automaticAllowed() { return may() && !paused(); },
    async pass(milliseconds: number) {
      const until = now() + milliseconds;
      await tick();
      for (let next = due(); next <= until; next = due()) {
        clock.pass(next - now());
        if (retry.size) changed = true;
        await tick();
      }
      clock.pass(until - now());
      await tick();
    },
    settled,
    async call(state: 'begins' | 'ends') {
      if (state === 'ends') {
        if (current && !current.manual) current.lastHeard = now();
        quietSince = now();
      }
      inCall = state === 'begins';
      await tick();
    },
    async title(text: string) {
      title = text;
      if (current && !current.manual && !refused.has('accessibility') && !current.windows.includes(text)) {
        const read = await world.settings.read();
        const patterns = read.state === 'right' ? read.settings.callPrograms.find(({ name }) => name === program.name)?.titlePatterns ?? [] : [];
        const matches = (title: string) => patterns.some((pattern) => new RegExp(pattern, 'u').test(title));
        const all = [...current.windows, text];
        current.windows = all.some(matches) ? all.filter(matches) : all;
        await save(current);
      }
    },
    /** A sentence takes three seconds. What nobody records is not written anywhere. */
    async say({ who, ...said }: Said) {
      const one = current;
      if (one && alive) {
        const track: Track = who === you ? 'mic' : 'app';
        const last = one.tracks[track].at(-1);
        if (last) {
          const start = (now() - one.pieceStarted) / 1000;
          const sentences = [...one.heard[track], { who, ...said, start, end: start + 3 }];
          if ((await files.write(`${one.folder}/${last.file}`, madeSound({ seconds: start + 3, sentences }))) === 'written') {
            one.heard[track] = sentences;
            spoken.push({ meeting: one.id, text: said.text });
          } else error = 'the disk is full';
        }
      }
      clock.pass(3000);
      await tick();
    },
    async deviceChanges() {
      if (current && alive) await piece(current, ['mic']);
    },
    allow(permission: Permission, allowed: boolean) {
      if (allowed) refused.delete(permission);
      else refused.add(permission);
    },
    /** What was waiting for a model or for the settings is asked about again. */
    askAgain() {
      parked.clear();
      changed = true;
    },
    dies() {
      alive = false;
      // Its transcription is its child and dies with it.
      running = null;
      transcribing = null;
      current = null;
      retry.clear();
      parked.clear();
    },
    /** A recording a crash left ends with its last piece. */
    async starts() {
      alive = true;
      changed = true;
      for (const { folder, meeting } of await app.meetings.all()) {
        if (meeting.status !== 'recording') continue;
        let last = Date.parse(meeting.started);
        for (const one of Object.values(meeting.tracks).flat()) {
          const info = await files.read(`${folder}/${one.file}`);
          if (info) last = Math.max(last, Date.parse(meeting.started) + (one.at + JSON.parse(new TextDecoder().decode(info)).seconds) * 1000);
        }
        await files.write(`${folder}/meeting.json`, JSON.stringify({ ...meeting, status: 'recorded', ended: iso(last) }));
      }
      await tick();
    },
    /** What the app writes into status.json while it lives. */
    status(): Status {
      return {
        updated: clock.now(), pid: 4321, recording: current?.id ?? null, ...(current ? { since: iso(current.started), byHand: current.manual } : {}),
        transcribing, queued: [], microphone: refused.has('microphone') ? 'not allowed' : 'allowed', accessibility: refused.has('accessibility') ? 'not allowed' : 'allowed',
        paused: paused(), ...(paused() ? { pausedUntil: pausedUntil === Infinity ? 'forever' : iso(pausedUntil!) } : {}), lastError: error ?? '', setupDone: done, page: 'answers', ...(leftAlone ? { leftAlone: [{ program: program.name, lastHeard: iso(now()) }] } : {}),
      };
    },
    /** What app/rules answers the page server; the person agrees to the sheet of the setup at once. */
    async asked(what: Ask): Promise<'done' | { refused: string }> {
      if (what.ask === 'setup') done = true;
      else if (what.ask === 'stop') {
        if (!current?.manual) return { refused: 'nothing is recorded by hand' };
        await close(false);
      } else {
        if (!done) return { refused: 'not set up yet: nothing is recorded' };
        if (refused.has('microphone')) return { refused: 'the microphone is not allowed (System Settings → Privacy & Security)' };
        const read = await app.meetings.areas();
        if ('refused' in read || !read.settings.some(({ name }) => name === what.area)) return { refused: `no such area: ${what.area}` };
        if (current) return { refused: 'already recording' };
        await begin(what.area, true);
      }
      await tick();
      return 'done';
    },
    /** The items of the menu the app would offer now. */
    offered(): string[] {
      const items = !done ? ['Finish setting up…']
        : [
          ...current ? [...current.manual ? ['Stop recording'] : [], 'Do not record this meeting, delete it'] : refused.has('microphone') ? [] : ['Record now'],
          ...paused() ? ['Resume'] : ['Pause for an hour', 'Pause until I resume'],
        ];
      return [...items, ...error ? ['Dismiss the error'] : [], 'Meetings…', 'Settings…', 'Glossary of names…'];
    },
    async choose(item: string, area?: string) {
      if (!alive || !this.offered().includes(item)) return `no menu item: ${item}`;
      if (item === 'Finish setting up…') done = area !== 'Not now';
      if (item === 'Record now' && may() && area) await begin(area, true);
      if (item === 'Stop recording') await close(false);
      if (item === 'Do not record this meeting, delete it') {
        leftAlone = inCall;
        quietSince = now();
        await discard();
      }
      if (item === 'Pause for an hour' || item === 'Pause until I resume') {
        pausedUntil = item === 'Pause for an hour' ? now() + 3_600_000 : Infinity;
        await close(true);
      }
      if (item === 'Resume') pausedUntil = null;
      if (item === 'Dismiss the error') error = null;
      await tick();
      return null;
    },
  };
}

export type Recorder = ReturnType<typeof simulatedRecorder>;
