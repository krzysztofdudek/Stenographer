// node test/run.mjs                 before every commit: nothing real
// node test/run.mjs <test file>…    while you build: these files, a contract on its real side too
// node test/run.mjs --all           once for a batch: the real side of every contract, the shipped program, the whole law
// node test/run.mjs --provider      the contracts against the test account of a service, and nothing else
// --jobs <n> takes fewer cores; --on runs the rest too when what failed last time fails again.
// One file, because the law lets the runner use no other: it is also the reporter of each test process and, loaded into
// every program of a run, counts what that program starts.
import { createHook } from 'node:async_hooks';
import child, { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, globSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';

const LOADS = `--import=${import.meta.url}`;
const watchedBy = (file) => ({ WATCHED: file, NODE_OPTIONS: `${(process.env.NODE_OPTIONS ?? '').replaceAll(LOADS, '')} ${LOADS}`.trim() });
const linesOf = (text) => text.split('\n').flatMap((line) => { try { return [JSON.parse(line)]; } catch { /* the last line of a program that was cut */ return []; } });

const starts = [];

function watch(file) {
  const say = (what) => appendFileSync(file, `${JSON.stringify(what)}\n`);
  if (isMainThread) say({ runs: process.pid, parent: process.ppid });
  const begin = (what, pid, one) => { starts.push({ at: performance.now(), one }); say({ started: what, pid }); };
  const { spawn } = child.ChildProcess.prototype;
  child.ChildProcess.prototype.spawn = function (...all) { const out = spawn.apply(this, all); begin(this.spawnargs.join(' '), this.pid, this); return out; };
  const nameOf = ([program, args]) => [program, ...Array.isArray(args) ? args : []].join(' ');
  const real = child.spawnSync;
  child.spawnSync = (...all) => { const out = real(...all); begin(nameOf(all), out.pid); return out; };
  // These two throw when the program fails, and never say which process it was.
  for (const name of ['execFileSync', 'execSync']) { const real = child[name]; child[name] = (...all) => { begin(nameOf(all)); return real(...all); }; }
  syncBuiltinESMExports();
}

if (process.env.WATCHED) watch(process.env.WATCHED);

const ENDS_MS = 500;
async function left() {
  const alive = () => starts.map(({ one }) => one).filter((one) => one?.pid && one.exitCode === null && one.signalCode === null);
  if (alive().length) await Promise.race([Promise.all(alive().map((one) => new Promise((resolve) => { one.once('exit', resolve); }))), new Promise((resolve) => { setTimeout(resolve, ENDS_MS); })]);
  return alive().map(({ spawnargs }) => spawnargs.join(' '));
}

const line = (what) => `${JSON.stringify(what)}\n`;

// Every world has a real disk, so the time in which a request to it is under way is the disk's and not a test standing
// still. A sleep and a wait for a program have no file request, and count as before.
const FILE_REQUESTS = new Set(['FSREQPROMISE', 'FSREQCALLBACK', 'FILEHANDLECLOSEREQ']);
function standing() {
  const pending = new Set();
  const idle = () => performance.eventLoopUtilization().idle;
  let [still, mark] = [0, idle()];
  const over = (id) => { if (pending.delete(id) && !pending.size) mark = idle(); };
  createHook({
    init(id, type) {
      if (!FILE_REQUESTS.has(type)) return;
      if (!pending.size) still += idle() - mark;
      pending.add(id);
    },
    before: over,
    destroy: over,
  }).enable();
  /** The milliseconds stood still since the process began. */
  return () => still + (pending.size ? 0 : idle() - mark);
}

export default async function* reporter(events) {
  const during = new Map();
  const stoodStill = standing();
  let began;
  for await (const { type, data } of events) {
    const top = data.nesting === 0;
    if (top && type === 'test:dequeue') began = stoodStill();
    if (top && type === 'test:complete') during.set(`${data.file} ${data.name}`, { stood: stoodStill() - began, programs: starts.filter(({ at }) => at > performance.now() - data.details.duration_ms - 20).length });
    if (type !== 'test:pass' && type !== 'test:fail') continue;
    const { error, duration_ms: ms, type: kind } = data.details;
    yield line({ ok: type === 'test:pass', group: kind === 'suite' || error?.failureType === 'subtestsFailed', top, skipped: data.skip !== undefined || data.todo !== undefined, name: data.name, file: data.file, ms, ...top && during.get(`${data.file} ${data.name}`), why: error?.cause?.stack ?? error?.message });
  }
  const { user, system } = process.cpuUsage();
  yield line({ busy: (user + system) / 1000, left: await left() });
}

async function run() {
  // A bare `node --test` takes every file of test/ for a test.
  if (process.env.NODE_TEST_CONTEXT) return;

  // Only the person who owns the project raises a limit or lets a test be skipped.
  const FILES = { memory: 'test/behaviour/**/*.test.ts', contracts: 'test/contracts/**/*.test.ts', whole: 'test/{smoke,browser}/**/*.test.ts' };
  const PROGRAMS_MOST = {
    'test/contracts/meetings/app-status.test.ts': 2,
    'test/contracts/meetings/notice.test.ts': 3,
    'test/contracts/meetings/opener.test.ts': 4,
    'test/contracts/meetings/queue.test.ts': 2,
    'test/contracts/meetings/sound.test.ts': 5,
    'test/contracts/meetings/speech.test.ts': 3,
    'test/contracts/shared/files.test.ts': 1,
    'test/smoke/commands.test.ts': 3,
    'test/smoke/day.test.ts': 8,
    'test/smoke/page.test.ts': 7,
    'test/smoke/trial.test.ts': 4,
    'test/smoke/up.test.ts': 20,
  };
  // up and check install a Mac app; the regular run is on Linux.
  const NEEDS_A_MAC = 'needs a Mac: the folders are swapped by macOS';
  const MAY_SKIP = {
    'a first installation: the app runs, the settings are written, check tells what is missing': NEEDS_A_MAC,
    'an update replaces the app and the program; off keeps the data, off --all takes it': NEEDS_A_MAC,
    'a new app that does not start gives the old one back': NEEDS_A_MAC,
    'a busy app is left alone, by up and by off': NEEDS_A_MAC,
    'a drawing is part of the app; one the new app refuses changes nothing': NEEDS_A_MAC,
    'the made-up app follows the agreement, and nothing of it shows': 'the made-up app is a Mac program',
    'the app speaks with the command it starts, and outlives one that no longer listens': 'the real side of the app is a Mac program',
  };
  const ALWAYS_REAL = 'sim/real-only.ts';

  /** Far from UTC, so that a day or an hour taken from the zone of the machine shows, whatever that zone is. */
  const ZONE = 'Pacific/Kiritimati';
  const TEST_HANGS_MS = 120_000;
  const RUN_HANGS_MS = 600_000;
  const WAITS_FROM_MS = 200;
  const IDLE_COUNTS_FROM_MS = 10_000;
  const WORTH_A_PROCESS_MS = 400;

  const root = fileURLToPath(new URL('../', import.meta.url));
  const given = process.argv.slice(2);
  const at = given.indexOf('--jobs');
  const jobs = (at >= 0 && Number(given[at + 1])) || availableParallelism();
  const only = given.filter((one, index) => !one.startsWith('--') && (at < 0 || index !== at + 1));
  const [all, provider] = [given.includes('--all'), given.includes('--provider')];
  const quick = !all && !provider && !only.length;
  const TIMES = join(tmpdir(), `test-times-${createHash('sha256').update(root).digest('hex').slice(0, 12)}.json`);
  const { ms: known = {}, red = [] } = (() => { try { return JSON.parse(readFileSync(TIMES, 'utf8')); } catch { return {}; } })();
  const found = (pattern) => globSync(pattern, { cwd: root }).filter((file) => !only.length || only.includes(file)).sort();
  const [memory, contracts, whole] = [FILES.memory, FILES.contracts, FILES.whole].map(found);
  const groups = [
    { files: contracts, args: [provider ? '--test-name-pattern=/^provider /' : `--test-skip-pattern=/^(provider${quick ? '|real' : ''}) /`] },
    ...provider ? [] : [{ files: [...memory, ...quick ? [] : whole], args: [] }],
  ];

  const files = groups.flatMap((group) => group.files);
  const first = given.includes('--on') ? [] : files.filter((file) => red.includes(file));
  const rounds = [first, files.filter((file) => !first.includes(file))].filter((round) => round.length)
    .map((round) => groups.map((group) => ({ ...group, files: group.files.filter((file) => round.includes(file)) })));

  function shares({ files, args }) {
    const total = files.reduce((sum, file) => sum + (known[file] ?? Infinity), 0);
    const count = Math.max(1, Math.min(jobs, files.length, Math.ceil(total / WORTH_A_PROCESS_MS)));
    const time = (file) => known[file] ?? WORTH_A_PROCESS_MS;
    const out = Array.from({ length: count }, () => ({ ms: 0, files: [], args }));
    for (const file of files.toSorted((a, b) => time(b) - time(a))) {
      const least = out.reduce((one, other) => other.ms < one.ms ? other : one);
      least.files.push(file);
      least.ms += time(file);
    }
    return out.filter((share) => share.files.length);
  }

  const running = new Set();
  const place = mkdtempSync(join(tmpdir(), 'test-run-'));
  const LOG = join(place, 'log');
  process.on('exit', () => { for (const child of running) child.kill('SIGKILL'); rmSync(place, { recursive: true, force: true }); });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

  function runShare(share) {
    const child = spawn(process.execPath, ['--test', '--test-isolation=none', '--test-force-exit', `--test-timeout=${TEST_HANGS_MS}`, `--test-reporter=${import.meta.url}`, ...share.args, ...share.files], { cwd: root, env: { ...process.env, TZ: ZONE, ...watchedBy(LOG) }, stdio: ['ignore', 'pipe', 'pipe'], timeout: RUN_HANGS_MS, killSignal: 'SIGKILL' });
    running.add(child);
    let [out, bad] = ['', ''];
    child.stdout.setEncoding('utf8').on('data', (part) => { out += part; });
    child.stderr.setEncoding('utf8').on('data', (part) => { bad += part; });
    return new Promise((resolve) => { child.once('close', (code, signal) => {
      running.delete(child);
      const lines = out.split('\n').flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
      resolve({ files: share.files, code: code ?? signal, bad, tests: lines.filter((line) => 'name' in line), ...lines.find((line) => 'busy' in line) ?? { busy: 0, left: [] } });
    }); });
  }

  const began = performance.now();
  const done = [];
  const isRed = (share) => share.code !== 0;
  for (const round of rounds) {
    if (done.some(isRed)) break;
    const waiting = round.flatMap(shares).toSorted((a, b) => b.ms - a.ms);
    await Promise.all(Array.from({ length: Math.min(jobs, waiting.length) }, async () => { for (let share = waiting.shift(); share; share = waiting.shift()) done.push(await runShare(share)); }));
  }
  const notRun = files.filter((file) => !done.some((share) => share.files.includes(file)));
  const wall = performance.now() - began;
  const law = all && !only.length && !notRun.length && existsSync(join(root, '.lawcheck')) ? spawnSync('lawcheck', ['check', '--full', '--strict'], { cwd: root, encoding: 'utf8' }) : { status: 0 };

  const seconds = (ms) => `${(ms / 1000).toFixed(2)} s`;
  /** Node names no file for a test file that does not load. */
  const relative = (file = 'a file that does not load') => file.replace(root, '');
  const told = done.flatMap((share) => share.tests).map((one) => ({ ...one, file: relative(one.file) }));
  const tests = told.filter((one) => !one.skipped && !one.group);
  const skipped = told.filter((one) => one.skipped);
  const failed = tests.filter((one) => !one.ok);
  const broken = done.filter((share) => share.code !== 0 && share.tests.every((one) => one.ok || one.skipped));
  const busy = done.reduce((so, share) => so + share.busy, 0);
  const programs = existsSync(LOG) ? linesOf(readFileSync(LOG, 'utf8')).filter((line) => 'started' in line).length : 0;

  const sideOf = ({ name, file }) => contracts.includes(file) ? /^(simulated|real|provider) (.+?):/.exec(name) : null;
  const real = [...new Set(tests.map(sideOf).filter((one) => one && one[1] !== 'simulated').map(([, side, port]) => side === 'real' ? port : `${port} at its provider`))].sort();
  const always = tests.some((one) => memory.includes(one.file)) && existsSync(join(root, ALWAYS_REAL)) ? Object.keys((await import(new URL(ALWAYS_REAL, `file://${root}`))).ALWAYS_REAL) : [];
  real.push(...always.map((port) => `${port} in every world`));
  if (programs) real.push(`${programs} programs`);

  const [perFile, perPart, still] = [{}, {}, {}];
  for (const one of told.filter(({ top, skipped: left }) => top && !left)) {
    perFile[one.file] = (perFile[one.file] ?? 0) + one.ms;
    if (!one.programs && (memory.includes(one.file) || sideOf(one)?.[1] === 'simulated')) (still[one.file] ??= []).push(one);
  }
  for (const [file, ms] of Object.entries(perFile)) { const part = file.split('/')[1]; perPart[part] = (perPart[part] ?? 0) + ms; }
  const redNow = [...failed.map((one) => one.file), ...broken.flatMap((share) => share.files)];
  try { writeFileSync(TIMES, JSON.stringify({ ms: { ...known, ...perFile }, red: [...new Set([...red.filter((file) => notRun.includes(file) || !files.includes(file)), ...redNow])] })); } catch (error) { console.log(`the times are not kept for the next run: ${error.message}`); }

  for (const one of failed) console.log(`FAILED ${one.name}\n  ${one.file}\n  ${one.why ?? ''}`);
  for (const { code, files, bad } of broken) console.log(`FAILED to run ${files.join(', ')}: ended with ${code}\n${bad}`);
  if (law.status !== 0) console.log(`FAILED the law\n${law.error?.message ?? `${law.stdout}${law.stderr}`}`);
  for (const one of skipped) console.log(`SKIPPED ${one.name}\n  ${one.file}`);
  if (notRun.length) console.log(`NOT RUN ${notRun.length} files: ${first.length} that failed the last time ran first, and what still fails is mended first; --on runs them all the same`);
  console.log(`parts: ${Object.entries(perPart).map(([part, ms]) => `${part} ${seconds(ms)}`).join(', ')}`);
  const most = (of) => told.filter((one) => one.top && one[of]).toSorted((a, b) => b[of] - a[of]).slice(0, 3);
  console.log(`longest: ${most('ms').map(({ name, ms }) => `${seconds(ms)} ${name}`).join(' · ')}`);
  const stood = most('stood').filter((one) => one.stood >= WAITS_FROM_MS);
  if (stood.length) console.log(`stood still, for time or for a program: ${stood.map(({ name, stood: ms }) => `${seconds(ms)} ${name}`).join(' · ')}`);
  if (wall > IDLE_COUNTS_FROM_MS) console.log(`idle: ${Math.round(Math.max(0, 1 - busy / (wall * Math.min(jobs, done.length))) * 100)}% of the ${Math.min(jobs, done.length)} places it took`);

  const programsMost = files.filter((file) => !notRun.includes(file)).reduce((sum, file) => sum + (PROGRAMS_MOST[file] ?? 0), 0);
  const faults = [
    tests.length === 0 && 'no test ran',
    ...only.filter((file) => !files.includes(file)).map((file) => `this run holds no ${file}`),
    ...files.filter((file) => /\.only\(|\bonly:\s*true/.test(readFileSync(join(root, file), 'utf8'))).map((file) => `${file} holds an "only", and it keeps the tests beside it from running`),
    ...tests.filter((one) => contracts.includes(one.file) && !sideOf(one)).map(({ name, file }) => `"${name}" in ${file} has to start with its side and its port, such as "real store: "`),
    ...skipped.filter(({ name }) => !MAY_SKIP[name]?.trim()).map(({ name, file }) => `"${name}" in ${file} is skipped; whether it may be is for the person who owns the project to say`),
    programs > programsMost && `the run started ${programs} programs and its files may start ${programsMost}; run the code inside the test`,
    ...Object.entries(still).map(([file, some]) => ({ file, ms: some.reduce((so, one) => so + one.stood, 0), longest: some.toSorted((a, b) => b.stood - a.stood)[0].name })).filter(({ ms }) => ms >= WAITS_FROM_MS)
      .map(({ file, ms, longest }) => `the tests of ${file} stood still for ${seconds(ms)}, "${longest}" the longest; a limit or a pause in the code they run is handed in, like the clock`),
    ...done.flatMap(({ left, files: those }) => left.map((one) => `a program was left running by ${those.join(', ')}: ${one}`)),
  ].filter(Boolean);
  for (const fault of faults) console.log(`FAULT ${fault}`);
  console.log(`REPORT Real: ${real.join(', ') || 'nothing'}. ${tests.length} tests, ${failed.length} failed, ${skipped.length} skipped${notRun.length ? `, ${notRun.length} files not run` : ''}, ${seconds(wall)}, ${seconds(busy)} of processor time${programs ? ' without the programs' : ''}`);
  process.exitCode = failed.length || broken.length || law.status !== 0 || faults.length ? 1 : 0;
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await run();
