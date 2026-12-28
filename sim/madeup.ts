// The made-up app in place of the simulated recorder, spoken to as test/messages/trial.json agrees.
import type { Recording } from './day.ts';
import { heardIn } from './ports/meetings/sound.ts';
import { madeSound, type openWorld } from './world.ts';

type World = Awaited<ReturnType<typeof openWorld>>;
type Line = Record<string, any>;
export type Program = { pid: number; ask(request: Line): Promise<{ calls: Line[]; answer: Line }>; kill(): Promise<void> };
export type Given = {
  start(): Program;
  /** Runs words of the command, as the app does, and gives its exit code. */
  command(words: string[]): Promise<number>;
  /** Sets a file's time to the world's clock. */
  touch(file: string, moment: string): void;
  /** Words of the start of the app which only the program that starts a world knows. */
  start_with: { defaults: string; icon: string; show: boolean; setUp: boolean; you: string };
};

const STEP_MS = 10_000;
/** A meeting that vanishes younger than this was a call too short to keep. */
const SHORT_MS = 60_000;
const CALL = { id: 7, bundle: 'com.microsoft.teams2' };
const DISCARD = 'Do not record this meeting, delete it';
const SETUP = 'Finish setting up…';
const AGREE = 'I understand, continue';

export async function madeUpSides(world: World, given: Given) {
  const { files, clock, data, root, pace, appStatus } = world;
  const { setUp, you, defaults, icon, show } = given.start_with;
  const now = () => Date.parse(clock.now());
  const text = async (file: string) => new TextDecoder().decode((await files.read(file)) ?? new Uint8Array());
  const json = async (file: string) => {
    const read = await text(file);
    return read.startsWith('{') && read.trimEnd().endsWith('}') ? (JSON.parse(read) as Line) : null;
  };

  let program: Program | null = null;
  let status: Line | null = null;
  let tail: Promise<unknown> = Promise.resolve();
  let presented = false;
  let waitsForMac = false;
  const refused = new Set<string>();
  const spoken: Recording['spoken'] = [];
  const dropped = new Set<string>();
  const deleted = new Set<string>();
  const pieces = new Map<string, string>();
  const running: { id: number; exit: number | null; done: Promise<void> }[] = [];
  let current: { id: string; folder: string; started: number; tracks: Record<'mic' | 'app', { file: string; at: number }[]> } | null = null;

  let macAsked = setUp;
  const permissions = () => ({ microphone: refused.has('microphone') ? 'refused' : macAsked ? 'allowed' : 'notAsked', accessibility: macAsked && !refused.has('accessibility') });

  async function idsOnDisk() {
    const out = new Set<string>();
    for (const area of await files.list(`${data}/meetings`)) {
      for (const { name } of await files.list(`${data}/meetings/${area.name}`)) {
        const meeting = await json(`${data}/meetings/${area.name}/${name}/meeting.json`);
        if (meeting) out.add(meeting.id);
      }
    }
    return out;
  }

  /** What the app says of itself, and the meeting it records; one it has thrown away as too short is noted. */
  async function lookAtApp() {
    status = await json(`${data}/status.json`);
    appStatus.is(program && status ? { app: 'running', pid: program.pid, status: status as never } : { app: 'not-running', status: status as never });
    const before = current;
    const folder = status?.recording as string | undefined;
    const meeting = folder ? await json(`${folder}/meeting.json`) : null;
    current = meeting ? { id: meeting.id, folder: folder!, started: Date.parse(meeting.started), tracks: meeting.tracks } : null;
    if (before && before.id !== current?.id && now() - before.started < SHORT_MS && !(await idsOnDisk()).has(before.id)) dropped.add(before.id);
  }

  async function made(call: Line) {
    if (call.call === 'record') {
      pieces.set(call.track, call.file);
      if ((await files.write(call.file, madeSound({ seconds: 0, sentences: [] }))) === 'written') given.touch(call.file, clock.now());
    }
    if (call.call === 'stopped') for (const [track, file] of pieces) if (file === call.file) pieces.delete(track);
    if (call.call === 'present') presented = true;
    if (call.call === 'permissions') waitsForMac = true;
    if (call.call === 'run') {
      const run = { id: call.id as number, exit: null as number | null, done: Promise.resolve() };
      run.done = given.command(call.words).then((exit) => { run.exit = exit; });
      running.push(run);
    }
  }

  /** One request at a time, and what the app called while answering it. */
  async function send(request: Line): Promise<Line> {
    if (!program) return { error: 'the app does not run' };
    const its = program;
    const turn = tail.then(() => its.ask(request));
    tail = turn.catch(() => {
      // The fault reaches the one who asked; only the turn goes on.
    });
    const { calls, answer } = await turn;
    for (const call of calls) {
      await made(call);
      if (call.call === 'serve') await send({ do: 'page-server', answers: true });
    }
    return answer;
  }

  /** Until every run of the command has ended and the app has been told, or stands held. */
  async function settled() {
    while (running.length) {
      const run = running[0]!;
      if (run.exit === null) {
        const held = pace.anyReached().then(() => 'held' as const);
        if ((await Promise.race([run.done, held])) === 'held') break;
      }
      running.shift();
      await send({ do: 'ended', id: run.id, exit: run.exit });
    }
    await lookAtApp();
  }

  async function pass(milliseconds: number) {
    const until = now() + milliseconds;
    do {
      clock.pass(Math.min(STEP_MS, until - now()));
      await send({ do: 'at', now: clock.now() });
      await settled();
    } while (now() < until);
  }

  let asks = 0;
  let asking: Promise<unknown>[] = [];
  /** What the page server asks goes to the made-up app; the person agrees to the sheet of the setup at once. */
  async function asked(ask: Line) {
    const answering = send({ do: 'asked', ask: { n: ++asks, ...ask }, button: AGREE }).then(async (said) => {
      await macAnswers();
      return said;
    });
    asking.push(answering);
    const said = await answering;
    if (said.answer?.ok) return 'done' as const;
    return { refused: String(said.answer?.refused ?? said.error) };
  }

  async function macAnswers() {
    if (!waitsForMac) return;
    waitsForMac = false;
    macAsked = true;
    await send({ do: 'permissions', ...permissions(), microphone: refused.has('microphone') ? 'refused' : 'allowed', accessibility: !refused.has('accessibility'), answered: true });
  }

  async function begin() {
    program = given.start();
    world.appRequests.is(asked);
    presented = false;
    await send({ do: 'start', base: root, defaults, icon, now: clock.now(), zone: 'UTC', seed: 1, pid: program.pid, show, ...permissions() });
    await settled();
  }

  if (setUp) await files.write(`${data}/setup-done`, '');
  await begin();

  const recorder: Recording = {
    spoken,
    dropped,
    get recording() { return current && program ? { started: current.started, manual: !!status?.byHand, tracks: current.tracks } : null; },
    get alive() { return !!program; },
    get error() { return status?.lastError || null; },
    get setupDone() { return !!status?.setupDone; },
    get automaticAllowed() { return !!status?.setupDone && !refused.has('microphone') && !status.paused; },
    pass,
    settled,
    async call(state) {
      await send({ do: 'processes', processes: [{ ...CALL, input: state === 'begins' }] });
      await pass(2000);
    },
    async title(title) {
      await send({ do: 'titles', titles: { 'Microsoft Teams': [title] } });
      await pass(2000);
    },
    async say({ who, ...said }) {
      const file = pieces.get(who === you ? 'mic' : 'app');
      if (program && current && file) {
        const meeting = await json(`${current.folder}/meeting.json`);
        const name = file.slice(file.lastIndexOf('/') + 1);
        const at = Object.values(meeting!.tracks as NonNullable<typeof current>['tracks']).flat().find((one) => one.file === name)?.at ?? 0;
        const start = Math.max(0, (now() - current.started) / 1000 - at);
        const heard = (await heardIn(files, file))?.sentences ?? [];
        if ((await files.write(file, madeSound({ seconds: start + 3, sentences: [...heard, { who, ...said, start, end: start + 3 }] }))) === 'written') {
          given.touch(file, clock.now());
          spoken.push({ meeting: current.id, text: said.text });
        }
      }
      await pass(3000);
    },
    async deviceChanges() {
      await send({ do: 'device-changed', track: 'mic' });
      await settled();
    },
    async allow(permission, allowed) {
      if (allowed) refused.delete(permission);
      else refused.add(permission);
      await send({ do: 'permissions', ...permissions() });
      await pass(2000);
    },
    /** The app asks again when the mark of the models changes. */
    async askAgain() {
      const mark = `${root}/cache/models/ready`;
      await files.write(mark, '');
      given.touch(mark, clock.now());
      await pass(2000);
    },
    async dies() {
      const gone = program;
      program = null;
      world.appRequests.is(null);
      running.length = 0;
      pieces.clear();
      await gone?.kill();
      await lookAtApp();
    },
    async starts() {
      if (!program) await begin();
    },
    async choose(item, area) {
      const before = current;
      const button = item === SETUP && area;
      const answer = await send(button ? { do: 'choose', path: [item], button } : { do: 'choose', path: area ? [item, area] : [item] });
      if (answer.error) return answer.error as string;
      if (item === DISCARD && before) dropped.add(before.id);
      await macAnswers();
      await pass(2000);
      return null;
    },
    async menu() {
      const answer = await send({ do: 'look-menu' });
      const lines = (items: Line[], indent: string): string[] => items.flatMap((one) => {
        if (one.separator) return [`${indent}—`];
        if (one.items) return [`${indent}${one.item} ▸`, ...lines(one.items, `${indent}    `)];
        return [one.item ? `${indent}[${one.item}]` : `${indent}${one.line}`];
      });
      return answer.menu ? lines(answer.menu, '').join('\n') : String(answer.error);
    },
    async disk(full) {
      await send({ do: 'disk', full });
      await settled();
    },
  };

  /** What the page did is waited for, and a meeting it removed was removed by the person. */
  async function acted(request: Line) {
    const before = await idsOnDisk();
    const answer = await send(request);
    // The page's ask is on its way while the press is answered; the app then writes its state.
    if (asking.length) {
      await Promise.all(asking.splice(0));
      await pass(2000);
    }
    await settled();
    const after = await idsOnDisk();
    for (const id of before) if (!after.has(id)) deleted.add(id);
    return (answer.error as string | undefined) ?? null;
  }
  const open = async () => {
    if (!presented) await send({ do: 'choose', path: ['Meetings…'] });
  };

  const window = {
    deleted,
    async look() {
      await open();
      const { page, error } = await send({ do: 'look-page' });
      if (!page) return String(error);
      return [page.text, ...(page.controls as string[]).map((name) => `[${name}]`), ...(page.field === null ? [] : [`the field holds "${page.field}"`])].join('\n');
    },
    async press(control: string) {
      await open();
      return acted({ do: 'press', control });
    },
    async type(value: string) {
      await open();
      return acted({ do: 'type', text: value });
    },
    async key(key: string) {
      await open();
      return acted({ do: 'key', key });
    },
  };

  return { recorder, window };
}
