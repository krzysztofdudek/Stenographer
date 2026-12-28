// A made-up day, for a person or an agent: `node sim/main.ts help`.
import { spawn } from 'node:child_process';
import { existsSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { httpDoor } from '../src/doors/http.ts';
import { words as command } from '../src/doors/words.ts';
import { milliseconds, openDay, type Day } from './day.ts';
import { idle } from './idle.ts';
import { madeUpSides, type Program } from './madeup.ts';
import { changes, did, HELP, LOOKS, MOVES, seen, told, wrongWord } from './telling.ts';
import { empty } from './worlds/empty.ts';
import { fresh } from './worlds/new.ts';
import { week } from './worlds/week.ts';

const WORLDS = { empty, new: fresh, week };
const FIRST_PORT = 4780;
const PORTS = 100;
const IDLE_MS = 3_600_000;
const APP = 'oma.stenographer.trial';

const repo = fileURLToPath(new URL('../', import.meta.url));
const socketOf = (port: number) => join(tmpdir(), `stenographer-day-${port}.sock`);

const connected = (path: string) => new Promise<ReturnType<typeof createConnection> | null>((resolve) => {
  const socket = createConnection(path);
  socket.once('connect', () => resolve(socket));
  socket.once('error', () => resolve(null));
});

const isFree = (port: number) => new Promise<boolean>((resolve) => {
  const server = createServer().once('error', () => resolve(false));
  server.listen(port, '127.0.0.1', () => { server.close(() => resolve(true)); });
});

async function freePort(asked: number | null) {
  for (let port = asked ?? FIRST_PORT; port < (asked ?? FIRST_PORT) + (asked ? 1 : PORTS); port++) {
    const other = await connected(socketOf(port));
    if (other) other.end();
    else if (await isFree(port)) return port;
  }
  throw new Error(asked ? `port ${asked} is taken` : 'no port is free for another day');
}

/** The made-up app, spoken to by lines of JSON. One that ends without being told ends the day. */
function madeUpProgram(file: string, gone: (why: string) => void): Program {
  const child = spawn(file, [], { stdio: ['pipe', 'pipe', 'pipe'] });
  let errors = '';
  let killed = false;
  child.stderr.setEncoding('utf8').on('data', (part) => { errors += part; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const ended = new Promise<void>((resolve) => { child.once('close', () => resolve()); });
  child.once('close', () => { if (!killed) gone(`the made-up app ended: ${errors.trim().slice(-500)}`); });
  let number = 0;
  return {
    pid: child.pid!,
    async ask(request) {
      const calls: Record<string, any>[] = [];
      child.stdin.write(`${JSON.stringify({ n: ++number, ...request })}\n`);
      for (;;) {
        const { value, done } = await lines.next();
        if (done) throw new Error(`the made-up app ended: ${errors.trim().slice(-500)}`);
        const line = JSON.parse(value) as Record<string, any>;
        if ('n' in line) return { calls, answer: line };
        calls.push(line);
      }
    },
    kill() {
      killed = true;
      child.kill('SIGKILL');
      return ended;
    },
  };
}

function built() {
  return new Promise<string>((resolve, reject) => {
    const build = spawn('swift', ['build', '--product', APP], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    for (const stream of [build.stdout, build.stderr]) stream.setEncoding('utf8').on('data', (part) => { said += part; });
    build.once('error', reject);
    build.once('close', (code) => (code === 0 ? resolve(join(repo, '.build/debug', APP)) : reject(new Error(`the made-up app does not build:\n${said}`))));
  });
}

async function demo(name: string, asked: number | null, show: boolean, after: number) {
  const world = WORLDS[name as keyof typeof WORLDS];
  if (!world) return fail(`no such world: ${name}. The worlds: ${Object.keys(WORLDS).join(', ')}`);
  const mac = process.platform === 'darwin';
  const app = mac ? await built() : null;
  const port = await freePort(asked);

  let day: Day | null = null;
  let opened: { close(): unknown } | null = null;
  let program: Program | null = null;
  let ending = false;
  const socket = socketOf(port);
  async function end(why: string | null, code = 0) {
    if (ending) return;
    ending = true;
    if (why) console.error(why);
    await program?.kill();
    rmSync(socket, { force: true });
    await (day ? day.move('end') : opened?.close());
    process.exit(code);
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => { void end(null, 130); });
  for (const fault of ['uncaughtException', 'unhandledRejection']) process.once(fault, (error) => { void end(`the day broke: ${(error as Error).stack ?? error}`, 1); });

  const said: string[] = [];
  const ran = async (application: Day['app'], words: string[]) => {
    if (words[0] === 'ui') return 'the page of this day is already open';
    const code = await command(application, words, { out: (line) => said.push(line), err: (line) => said.push(line), cwd: day!.root, data: `${day!.data}/meetings`, version: '0.1.0' });
    return [...said.splice(0), ...(code ? [`ended with ${code}`] : [])].join('\n');
  };

  day = await openDay({ ...world, config: { ...(world.config as object), port } }, {
    run: ran,
    sides: app ? (made) => madeUpSides((opened = made), {
      start: () => (program = madeUpProgram(app, (why) => { void end(why, 1); })),
      command: async (words) => (await command(made.app, words, { out: () => {}, err: () => {}, cwd: made.root, data: `${made.data}/meetings`, version: '0.1.0' })) ?? 0,
      touch: (file, moment) => utimesSync(file, new Date(moment), new Date(moment)),
      start_with: { defaults: join(repo, 'src/shared/domain/defaults.json'), icon: join(repo, 'app/drawing/Icon.svg'), show, setUp: world.setUp, you: world.you },
    }) : undefined,
  });
  const running = day;
  if ((await httpDoor(running.app, port)) === 'port-taken') return end(`port ${port} is taken`, 1);

  const journal = join(running.root, 'journal.json');
  let moves = 0;

  async function answer([verb, ...rest]: string[]): Promise<{ text: string; code: number }> {
    moves++;
    const refuse = (text: string) => ({ text, code: 1 });
    if (verb === 'look') {
      const what = rest[0] ?? '';
      if (!LOOKS.includes(what)) return refuse(`no such thing to look at: ${what}. You can look at: ${LOOKS.join(', ')}`);
      if (what === 'menu' && !mac) return refuse('the menu needs a Mac');
      return { text: String(await running.move('look', what)) || `(no ${what})`, code: 0 };
    }
    const [move = '', ...args] = rest;
    const known = MOVES.find(([word]) => word === move);
    if (!known) return refuse(wrongWord(move));
    if (move === 'end') return { text: 'The day has ended and its folder is removed.', code: 0 };
    if (!args.length && known[1] !== move) return refuse(`${move} needs more, for example: ${known[1]}`);
    const inWindow = move === 'press' || move === 'type' || move === 'key';
    const before = await seen(running);
    const shown = inWindow ? String(await running.move('look', 'window')).split('\n') : [];
    const result = await running.move(move, ...args);
    writeFileSync(journal, `${JSON.stringify(running.journal)}\n`);
    const window = inWindow ? changes(shown, String(await running.move('look', 'window')).split('\n')) : [];
    const own = result === 'held' ? ['held: it stands still until you release it'] : typeof result === 'string' && result ? [result] : [];
    const after = await seen(running);
    const more = move === 'run' && own.length ? null : did(move, args, !!running.recorder.recording);
    const refused = ['press', 'type', 'key', 'choose'].includes(move) && own.length > 0;
    return { text: [told(before, after), ...(more ? [more] : []), ...window, ...own].join('\n'), code: refused ? 1 : 0 };
  }

  let turn: Promise<unknown> = Promise.resolve();
  if (existsSync(socket)) rmSync(socket, { force: true });
  createServer((client) => {
    createInterface({ input: client }).once('line', (line) => {
      const request = JSON.parse(line) as string[];
      turn = turn.then(async () => {
        let reply: { text: string; code: number };
        try {
          reply = await answer(request);
        } catch (error) {
          // A move that cannot be made, or a check that no longer holds, is the answer; the day goes on.
          reply = { text: (error as Error).message, code: 1 };
        }
        const ends = request[0] === 'do' && request[1] === 'end';
        client.end(`${JSON.stringify(reply)}\n`, () => { if (ends) void end(null); });
      });
    });
  }).listen(socket);

  console.log(`Real: disk. Simulated: clock, sound, titles, permissions, speech, notice, queue${mac ? ', macOS under the made-up app' : ', the app'}. World: ${name}, seed 1, first day ${running.clock.now().slice(0, 10)}.\nopen at http://127.0.0.1:${port}   journal in ${journal}`);
  await idle(after, () => moves);
  await end(`nobody has moved for ${after === IDLE_MS ? 'an hour' : `${after / 1000} s`}: the day ends`, 0);
}

function fail(why: string) {
  console.error(why);
  process.exitCode = 1;
}

async function ask(port: string | undefined, request: string[]) {
  const socket = await connected(socketOf(Number(port)));
  if (!socket) return fail(`no day runs at ${port}. Start one: node sim/main.ts demo empty`);
  const [line] = await new Promise<string[]>((resolve) => {
    const got: string[] = [];
    createInterface({ input: socket }).on('line', (one) => got.push(one)).once('close', () => resolve(got));
    socket.write(`${JSON.stringify(request)}\n`);
  });
  if (!line) return fail('the day ended before it answered');
  const { text, code } = JSON.parse(line) as { text: string; code: number };
  console.log(text);
  process.exitCode = code;
}

const argv = process.argv.slice(2);
const show = argv.includes('--show');
if (show) argv.splice(argv.indexOf('--show'), 1);
const [verb, first, ...rest] = argv;

if (verb === 'demo') {
  const at = rest.indexOf('--port');
  const limit = rest.indexOf('--idle');
  await demo(first ?? '', at >= 0 ? Number(rest[at + 1]) : null, show, limit >= 0 ? milliseconds(rest[limit + 1] ?? '') : IDLE_MS);
} else if (verb === 'do' && first) await ask(first, ['do', ...rest]);
else if (verb === 'look' && first) await ask(first, ['look', ...rest]);
else if (verb === 'end' && first) await ask(first, ['do', 'end']);
else {
  console.log(HELP);
  if (verb && verb !== 'help') fail(`no such word: ${verb}. The words: demo, do, look, end, help`);
}
