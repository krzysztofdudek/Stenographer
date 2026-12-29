import { resolve } from 'node:path';
import type { App } from '../app.ts';
import { httpDoor } from './http.ts';

export type Io = { out(line: string): void; err(line: string): void; cwd: string; data: string; version: string };

const HELP = `stenographer: meetings recorded and written down on this computer

  import <file> [--area <area>] [--title "<title>"]
                                       a recording with everyone in one track, as a meeting
  process <meeting folder>             hand a meeting to the app to be transcribed
  name <meeting folder> "<speaker now>" "<name>"
                                       name a speaker: kept on that voice, learnt, and given in every meeting where the
                                       voice is clearly the same
  absent <meeting folder> "<name>"     that person was not at the meeting: nothing names anyone so in it again; naming a
                                       voice so there undoes it
  delete <meeting folder>              remove a meeting: its folder, the area's copy, its voice prints and samples
  move <meeting folder> <area>         the meeting belongs to another area
  list                                 the meetings, newest first, with their state
  ui [--port <port>]                   the window's page: meetings, people, labelling
  person rename "<name>" "<new name>"  a person renamed everywhere; onto an existing name: merged
  person forget "<name>"               a person forgotten: the voice is a "Speaker N" again
  learn                                the voices of the people made again from the labelled samples
  tidy                                 finish what was cut off and remove recordings of transcribed meetings
  busy                                 may the app be stopped or replaced now (exit 0: yes)
  check                                what works and what does not, a line for each thing
  up                                   bring what is missing: a model, the command, the settings
  version                              the version of Stenographer`;

type Refused = { refused: string };
const isRefused = (value: unknown): value is Refused => typeof value === 'object' && value !== null && 'refused' in value;

const EXIT = { done: 0, nothing: 0, waits: 75, failed: 1 } as const;
const PORT_TAKEN = 4;

/** Null when the server is up and the program stays. */
export async function words(app: App, argv: string[], io: Io): Promise<number | null> {
  const [word, ...rest] = argv;
  const flag = (name: string) => {
    const at = rest.indexOf(`--${name}`);
    return at < 0 ? null : rest.splice(at, 2)[1] ?? null;
  };
  const has = (name: string) => {
    const at = rest.indexOf(`--${name}`);
    if (at >= 0) rest.splice(at, 1);
    return at >= 0;
  };
  const folder = () => resolve(io.cwd, rest[0]!);
  const fail = (why: string) => {
    io.err(`stenographer: ${why}`);
    return 1;
  };
  const say = <T>(value: T, line: (value: Exclude<T, Refused>) => string) => {
    if (isRefused(value)) return fail(value.refused);
    const text = line(value as Exclude<T, Refused>);
    if (text) io.out(text);
    return 0;
  };
  const help = () => {
    io.out(HELP);
    return 2;
  };

  async function run(): Promise<number | null> {
    switch (word) {
      case 'process': {
        const owned = has('owned');
        if (rest.length !== 1) return help();
        if (!owned) return say(await app.meetings.handOver(folder()), ({ line }) => line);
        const done = await app.meetings.transcribe(folder());
        if (isRefused(done)) return fail(done.refused);
        if (done.outcome === 'failed') io.err(`stenographer: ${done.why}`);
        if (done.outcome === 'done') io.out(done.folder!);
        return EXIT[done.outcome];
      }
      case 'import': {
        const [area, title] = [flag('area'), flag('title')];
        if (rest.length !== 1) return help();
        return say(await app.meetings.importFile(folder(), { area, title }), (made) => `${made.folder}\n${made.line}`);
      }
      case 'name':
        if (rest.length !== 3) return help();
        return say(await app.meetings.nameSpeaker(folder(), rest[1]!, rest[2]!), (count) => `${count} meetings named again`);
      case 'absent':
        if (rest.length !== 2) return help();
        return say(await app.meetings.markAbsent(folder(), rest[1]!), (count) => `${count} meetings named again`);
      case 'delete':
        if (rest.length !== 1) return help();
        return say(await app.meetings.delete(folder()), (result) => result);
      case 'move':
        if (rest.length !== 2) return help();
        return say(await app.meetings.move(folder(), rest[1]!), (result) => result);
      case 'list':
        for (const one of await app.meetings.listed()) {
          const [status, why] = 'damaged' in one.meeting ? ['damaged', one.meeting.damaged] : [one.meeting.status, one.meeting.error || one.meeting.copyError];
          io.out(`${status.padEnd(12)} ${one.folder}${why ? `  (${why})` : ''}`);
        }
        return 0;
      case 'person': {
        const [what, ...names] = rest;
        if (what === 'rename' && names.length === 2) return say(await app.people.rename(names[0]!, names[1]!), (done) => `${done.merged ? 'merged' : 'renamed'}: ${done.samples} samples, ${done.meetings} meetings named again`);
        if (what === 'forget' && names.length === 1) return say(await app.people.forget(names[0]!), (done) => [`forgotten: ${done.samples} samples, ${done.meetings} meetings named again`, ...done.stands].join('\n'));
        return help();
      }
      case 'ui': {
        const port = Number(flag('port') ?? (await app.port()));
        has('owned');
        if (rest.length || !Number.isInteger(port) || port < 1 || port > 65535) return help();
        if ((await httpDoor(app, port)) === 'port-taken') {
          io.err(`stenographer: port ${port} is taken`);
          return PORT_TAKEN;
        }
        io.out(`http://127.0.0.1:${port}  (Ctrl-C ends it; data: ${io.data})`);
        return null;
      }
      case 'learn':
        return say(await app.people.learn(), (done) => `${done.people} people from ${done.samples} labelled samples; ${done.meetings} meetings named again${done.left ? `; ${done.left} samples without sound left out` : ''}`);
      case 'tidy':
        return say(await app.tidy(), (done) => `${done.removed} recordings removed`);
      case 'version':
        if (rest.length) return help();
        io.out(io.version);
        return 0;
      case 'busy': {
        const why = await app.meetings.busy();
        if (why) io.out(why);
        return why ? 1 : 0;
      }
      default:
        return help();
    }
  }

  try {
    return await run();
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}
