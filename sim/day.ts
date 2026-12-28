import { broken, meetingsOnDisk } from './checks.ts';
import { simulatedRecorder, type Permission, type Recorder } from './recorder.ts';
import { simulatedWindow } from './window.ts';
import { openWorld, type Recorded } from './world.ts';

export type Description = {
  you: string;
  config: unknown;
  setUp: boolean;
  /** What happened before the first day; the application transcribes it itself. */
  before: Recorded[];
  /** Whom the person has named since: the meeting of `before`, the speaker shown then, the name. */
  named?: [meeting: number, speaker: string, name: string][];
  /** What `ids.below` gives while `before` is transcribed: it says which lines are drawn for the random checks. */
  drawn?: number[];
};

/** `run` takes the words of the command to the door, which only the program that starts a world may use. */
export type Given = {
  run?: (app: World['app'], words: string[]) => Promise<string>;
  /** Who plays the app and its window in place of the simulated recorder: on a Mac the made-up app. */
  sides?: (world: World) => Promise<{ recorder: Recording; window: Screen }>;
};

type World = Awaited<ReturnType<typeof openWorld>>;
type Screen = { deleted: Set<string>; look(): Promise<string>; press(control: string): Promise<string | null>; type(text: string): Promise<string | null>; key(key: string): Promise<string | null> };
/** What a day asks of whoever records. */
export type Recording = Omit<Recorder, 'recording' | 'offered' | 'status' | 'asked' | 'askAgain'> & {
  recording: Pick<NonNullable<Recorder['recording']>, 'started' | 'manual' | 'tracks'> | null;
  offered?(): string[];
  menu?(): Promise<string>;
  askAgain(): unknown;
  disk?(full: boolean): Promise<unknown>;
};

/** The buttons of the sheet which the setup opens. */
export const SHEET = ['I understand, continue', 'Not now'];

const UNITS: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };

export function milliseconds(text: string) {
  const found = /^(\d+)([smhd])$/.exec(text);
  if (!found) throw new Error(`a time is a number with s, m, h or d, not ${text}`);
  return Number(found[1]) * UNITS[found[2]!]!;
}

export async function openDay(description: Description, { run, sides }: Given = {}) {
  const world = await openWorld({ config: description.config });
  world.ids.gives(...(description.drawn ?? []));
  // Each name is given before the next meeting is transcribed, as a person who reads them as they come.
  for (const [at, one] of description.before.entries()) {
    const done = await world.meeting(one);
    for (const [meeting, speaker, name] of description.named ?? []) {
      if (meeting === at) await world.app.meetings.nameSpeaker(done, speaker, name);
    }
  }
  const simulated = sides ? null : simulatedRecorder(world, { setupDone: description.setUp, you: description.you });
  const { recorder, window }: { recorder: Recording; window: Screen } = simulated
    ? { recorder: simulated, window: simulatedWindow(world) }
    : await sides!(world);
  /** A living app answers its page server and writes its state; a dead one falls silent. The made-up app does both itself. */
  const publish = () => {
    if (!simulated) return;
    world.appRequests.is(simulated.alive ? simulated.asked : null);
    if (simulated.alive) world.appStatus.is({ app: 'running', pid: 4321, status: simulated.status() });
  };
  publish();
  const settingsChanged = () => recorder.askAgain();
  const journal: string[][] = [];
  const deleted = window.deleted;
  const held: Promise<unknown>[] = [];

  let folders: string[] = [];
  /** The meetings' copies in the folders of the areas; a settings file that cannot be read keeps the folders last read. */
  async function copies() {
    const read = new TextDecoder().decode((await world.files.read(`${world.root}/config/config.json`)) ?? new Uint8Array());
    try {
      folders = (JSON.parse(read).areas as { folder?: string }[]).flatMap(({ folder }) => (folder ? [folder] : []));
    } catch {
      // Nothing to read the folders from: what was known still stands on the disk.
    }
    const found: string[] = [];
    for (const folder of folders) {
      for (const { name } of await world.files.list(folder.replace(/^~/, world.root))) found.push(`copy ${folder}/${name}`);
    }
    return found;
  }

  async function look(what: string) {
    if (what === 'window') return window.look();
    if (what === 'notices') return world.notice.shown.join('\n');
    if (what === 'files') {
      const meetings = (await meetingsOnDisk(world)).map(({ folder, meeting }) => `${meeting.status} ${folder.slice(`${world.data}/meetings/`.length)}`);
      return [...meetings, ...await copies()].join('\n');
    }
    if (what === 'menu') return recorder.menu ? recorder.menu() : recorder.offered!().join('\n');
    throw new Error(`no such thing to look at: ${what}`);
  }

  /** A control is also taken by its words without the key that stands before them, and a wrong one is answered with all. */
  async function press(text: string) {
    const names = [...(await window.look()).matchAll(/^\[(.*)\]$/gm)].map((found) => found[1]!);
    if (names.some((name) => name.startsWith(text))) return window.press(text);
    const worded = [...new Set(names.filter((name) => name.replace(/^(←|[0-9a-z/]|Space|Tab) /, '').startsWith(text)))];
    if (worded.length === 1) return window.press(worded[0]!);
    return `no control: ${text}. The controls: ${[...new Set(names)].join(' | ')}`;
  }

  /** The moves of the design, by the words that make them. */
  const moves: Record<string, (args: string[]) => unknown> = {
    call: ([state]) => recorder.call(state as 'begins' | 'ends'),
    title: ([text]) => recorder.title(text!),
    say: ([who, text, ...flags]) => recorder.say({ who: who!, text: text!, ...(flags.includes('--lang') ? { lang: flags[flags.indexOf('--lang') + 1] } : {}), ...(flags.includes('--unsure') ? { unclear: true } : {}) }),
    device: () => recorder.deviceChanges(),
    disk: ([state]) => {
      world.files.diskFull(state === 'full');
      return recorder.disk?.(state === 'full');
    },
    speech: ([state]) => {
      world.speech.failsWith(state === 'fails' ? 'the speech models failed' : null);
      world.speech.lacks(state === 'missing' ? ['speaker model'] : []);
      return state === 'works' ? recorder.askAgain() : undefined;
    },
    refuse: ([permission]) => recorder.allow(permission as Permission, false),
    allow: ([permission]) => recorder.allow(permission as Permission, true),
    hold: ([operation]) => world.pace.hold(operation!),
    release: async ([operation]) => {
      world.pace.release(operation!);
      await Promise.all(held.splice(0));
      await recorder.settled();
    },
    app: ([state]) => (state === 'dies' ? recorder.dies() : recorder.starts()),
    pass: ([time]) => recorder.pass(milliseconds(time!)),
    choose: ([item, area]) => {
      if (item === 'Finish setting up…' && area && !SHEET.includes(area)) return `the sheet has no button ${area}: ${SHEET.join(' | ')}`;
      return recorder.choose(item!, area);
    },
    press: ([control]) => press(control!),
    type: ([text]) => window.type(text!),
    key: ([key]) => window.key(key!),
    // As an editor saves: without the lock.
    edit: async ([file, text]) => {
      if (file !== 'settings' && file !== 'glossary') throw new Error(`a file to edit is settings or glossary, not ${file}`);
      const path = `${world.root}/config/${file === 'settings' ? 'config.json' : 'glossary.txt'}`;
      const old = new TextDecoder().decode((await world.files.read(path)) ?? new Uint8Array());
      await world.files.write(path, text!);
      await settingsChanged();
      // The one who makes a file wrong has to be able to put it back.
      return `before, it read:\n${old.trimEnd()}`;
    },
    // `~` is the world's own folder.
    folder: async ([path]) => {
      if (!path!.startsWith('~/')) throw new Error('a folder of a world begins with ~/');
      const file = `${world.root}/${path!.slice(2)}/.made`;
      await world.files.write(file, '');
      await world.files.remove(file);
    },
    run: (words) => {
      if (!run) throw new Error('run needs the program that starts a world');
      // As in a shell, where `~` is the world's own folder.
      return run(world.app, words.map((word) => word.replace(/^~(?=\/)/, world.root)));
    },
    look: ([what]) => look(what!),
    end: () => world.close(),
  };

  return {
    ...world,
    recorder,
    journal,
    deleted,
    /** Gives what the move says, or 'held' when something it does stands still. */
    async move(name: string, ...args: string[]): Promise<unknown> {
      const act = moves[name];
      if (!act) throw new Error(`no such move: ${name}`);
      journal.push([name, ...args]);
      const reached = world.pace.anyReached().then(() => 'held' as const);
      const running = Promise.resolve(act(args));
      const result = name === 'release' ? await running : await Promise.race([running, reached]);
      if (name !== 'end') publish();
      if (result === 'held') held.push(running);
      if (name === 'end' || name === 'look' || result === 'held') return result;
      // A held write would hold the checks' own reads back from a true state.
      if (!held.length) {
        const found = await broken(world, recorder, deleted);
        if (found.length) throw new Error(`after ${journal.map((move) => move.join(' ')).join('; ')}: ${found.join('; ')}`);
      }
      return result;
    },
  };
}

export type Day = Awaited<ReturnType<typeof openDay>>;
