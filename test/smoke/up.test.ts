// up, check and off in a made-up home: a small made-up app and command, and launchctl, swift, uv, curl and the rest
// replaced by scripts. The made-up Python swaps two folders as the real one does, so these tests run on every system. Nothing of this computer's own installation is read, stopped or started.
import { describe, test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as ran } from '../driver/run.ts';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const put = (file: string, text: string, mode?: number) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); if (mode) chmodSync(file, mode); };
const sha = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const filesOf = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((one) => one.isDirectory() ? filesOf(join(folder, one.name)).map((name) => `${one.name}/${name}`) : [one.name]).sort();
// The made-up code of the voice print model, and the one sum `up` holds it against.
const REDIM = ['hubconf.py', 'redimnet2/__init__.py'];
const REDIM_SUM = sha(REDIM.map((name) => `${sha('code\n')}  ${name}\n`).join(''));
const APPLE = ['git', 'python', 'python3', 'xcrun', 'make', 'cc', 'clang', 'strip', 'lipo'];

function world(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'stenographer-up-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const f = (name: string) => join(dir, name);
  const repo = f('repo'), stubs = f('stubs'), base = f('moved'), home = f('home');
  mkdirSync(repo, { recursive: true });
  for (const file of ['up', 'check', 'off', 'build', 'package.json', 'Package.swift']) copyFileSync(join(REPO, file), join(repo, file));
  writeFileSync(join(repo, 'up'), readFileSync(join(repo, 'up'), 'utf8').replace(/^redim_sha=\w+$/m, `redim_sha=${REDIM_SUM}`));
  cpSync(join(REPO, 'src', 'shared'), join(repo, 'src', 'shared'), { recursive: true });
  for (const file of ['requirements.txt', 'models.py']) cpSync(join(REPO, 'speech', file), join(repo, 'speech', file));
  put(join(repo, 'app', 'program', 'main.swift'), 'new');
  put(join(repo, 'app', 'drawing', 'Icon.svg'), 'one');
  put(join(repo, 'src', 'x.ts'), '1\n');
  put(join(repo, 'src', 'main.ts'), `import { existsSync } from 'node:fs';
if (process.argv[2] === 'busy' && existsSync(${JSON.stringify(f('busy'))})) { console.log('a meeting is being recorded'); process.exit(1); }\n`);
  put(f('asked'), '');
  // `cut` names a program and its words: that one ends whoever called it, as a Mac that is switched off would.
  const cut = f('cut');
  const stops = (name: string) => `if [ -f "${cut}" ]; then case "${name} $*" in $(cat "${cut}")) rm "${cut}"; kill -9 $PPID; exit 1;; esac; fi`;
  const stub = (name: string, body = '') => put(join(stubs, name), `#!/bin/sh\necho "${name} $*" >> "${f('asked')}"\n${stops(name)}\n${body}\n`, 0o755);
  for (const name of ['codesign', 'ffmpeg', 'xcode-select', 'sleep', 'iconutil']) stub(name);
  for (const name of APPLE) stub(name, 'exit 1');
  stub('sw_vers', 'echo 15.1');
  stub('xattr', `[ -f "${f('browser')}" ]`);
  // `uv venv` leaves a Python behind; the made-up Hugging Face hands the speaker model to nobody.
  put(f('python'), `#!/bin/sh\ncase "$*" in *speaker-diarization*) exit 1;; *renamex_np*) ${stops('swap')}\n  mv "$4" "$4.t" && mv "$5" "$4" && mv "$4.t" "$5";; esac\n`, 0o755);
  stub('uv', `if [ "$1" = venv ]; then for d; do :; done; mkdir -p "$d/bin"; cp "${f('python')}" "$d/bin/python"; fi`);
  stub('defaults', 'printf \'(\\n    "es-ES",\\n    "en-ES"\\n)\\n\'');
  // A made-up download is one word, and has the sum that `up` wants of the file in its place.
  stub('shasum', `for f; do :; done
if [ -f "$f" ] && [ "$(cat "$f")" = model ]; then n="\${f#*/cache/models/}"; awk -v n="\${n%.part}" 'NF == 2 && $2 == n { print $1 "  -" }' "${join(repo, 'up')}"; else exec /usr/bin/shasum "$@"; fi`);
  // The made-up app is one word; run, it is the program of that name.
  for (const name of ['new', 'old', 'crash']) stub(name);
  stub('lacking', 'echo "Icon.svg has no drawing named paused"; exit 1');
  stub('uname', '[ "$1" = -m ] && echo arm64 || echo Darwin');
  stub('curl', `out=; url=; while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift;; http*) url="$1";; esac; shift; done
case "$out $url" in "/dev/null "*) ;; *" "*/archive/*) r="${f('archive')}"; mkdir -p "$r/x/redimnet2"; echo code > "$r/x/hubconf.py"; echo code > "$r/x/redimnet2/__init__.py"; tar -czf "$out" -C "$r" x;; *) echo model > "$out";; esac`);
  stub('swift', `show=; while [ $# -gt 0 ]; do case "$1" in --scratch-path) out="$2/bin";; --package-path) from="$2";; --show-bin-path) show=1;; esac; shift; done
[ -z "$show" ] || { echo "$out"; exit; }
mkdir -p "$out"; cp "$from/app/program/main.swift" "$out/Stenographer"; chmod +x "$out/Stenographer"`);
  // launchd: the started "app" is what its file says; "new" and "old" write their status, anything else ends at once
  const exe = join(base, 'program', 'Stenographer.app', 'Contents', 'MacOS', 'Stenographer');
  put(f('start'), `rm -f "${f('pid')}"; read -r v < "${exe}" || :
case "$v" in new|old) echo >> "${f('starts')}"; n=$(wc -l < "${f('starts')}" | tr -d ' '); echo $n > "${f('pid')}"; echo "$v" > "${f('running')}";; esac\n`);
  stub('launchctl', `case "$1" in
print) [ -f "${f('loaded')}" ] || exit 1
  [ -f "${f('pid')}" ] || exit 0; read -r p < "${f('pid')}"
  echo >> "${f('looks')}"; n=$(wc -l < "${f('looks')}" | tr -d ' ')
  printf '{"pid":%s,"updated":"%s","microphone":"allowed","accessibility":"allowed","lastError":"","page":"answers"}' "$p" "$n" > "${join(base, 'data', 'status.json')}"
  echo "	pid = $p";;
kickstart) . "${f('start')}";;
bootstrap) : > "${f('loaded')}"; . "${f('start')}";;
bootout) rm -f "${f('loaded')}" "${f('pid')}";;
esac`);
  const env = { HOME: home, STENOGRAPHER_HOME: base, TMPDIR: dir, PATH: `${stubs}:${dirname(process.execPath)}:/usr/bin:/bin` };
  put(join(home, '.cache', 'huggingface', 'token'), 'made-up\n');
  const whisper = join(home, '.cache', 'huggingface', 'hub', 'models--mlx-community--whisper-large-v3-mlx', 'snapshots', '49e6aa286ad60c14352c404340ded53710378a11', 'weights.npz');
  put(whisper, 'made-up');
  const run = (script: string, ...args: string[]) => ran('bash', [join(repo, script), ...args], { env, cwd: dir });
  const program = join(base, 'program');
  /** The command `up` left, with its words. */
  const command = (word: string, more: NodeJS.ProcessEnv = {}) => ran('bash', [join(program, 'stenographer'), word], { env: { ...env, ...more }, cwd: dir });
  /** A release as the archive holds it, made from the working copy, with a made-up app. */
  const release = (version: string, at = f('release'), sources = `${version}\n`) => {
    rmSync(at, { recursive: true, force: true });
    for (const name of ['up', 'check', 'off', 'package.json', 'src', 'speech']) cpSync(join(repo, name), join(at, name), { recursive: true });
    put(join(at, 'Stenographer.app', 'Contents', 'MacOS', 'Stenographer'), version, 0o755);
    put(join(at, 'Stenographer.app', 'Contents', 'Resources', 'source.sha256'), sources);
    put(join(at, 'SHA256SUMS'), filesOf(at).map((name) => `${sha(readFileSync(join(at, name)))}  ${name}\n`).join(''));
    return { at, up: () => ran('bash', [join(at, 'up')], { env, cwd: dir }) };
  };
  return {
    repo, base, home, exe, f, run, stub, whisper, program, env, command, release,
    cut: (where: string) => put(cut, where),
    asked: () => readFileSync(f('asked'), 'utf8'),
    bytes: (...names: string[]) => names.map((name) => readFileSync(join(base, name), 'utf8')),
    running: () => (existsSync(f('pid')) ? readFileSync(f('running'), 'utf8').trim() : null),
    installed: async (version: string) => { put(join(repo, 'app', 'program', 'main.swift'), version); const r = await run('up'); assert.equal(r.status, 0, r.stdout + r.stderr); return r; },
  };
}

/** The command and what it starts Node with, marked so that a rewrite would show. */
const COMMAND = ['program/stenographer', 'program/node-path'];
const marked = (w: ReturnType<typeof world>) => {
  for (const [name, more] of [['program/stenographer', '# old\n'], ['program/node-path', '\n']] as const) writeFileSync(join(w.base, name), more, { flag: 'a' });
  return w.bytes(...COMMAND);
};
const SETTINGS = ['config/config.json', 'config/glossary.txt'];
const own = (w: ReturnType<typeof world>) => {
  put(join(w.base, 'config', 'config.json'), '{ "you": "Me" }\n');
  put(join(w.base, 'config', 'glossary.txt'), 'Stenographer\n');
  return w.bytes(...SETTINGS);
};
/** Every program of the system but Node. */
const withoutNode = (w: ReturnType<typeof world>) => {
  const tools = w.f('tools');
  mkdirSync(tools);
  // On Linux the two are one folder, and some of its names point nowhere.
  const found = new Map(['/bin', '/usr/bin'].flatMap((folder) => readdirSync(folder).map((name) => [name, join(folder, name)] as const)));
  found.delete('node');
  for (const [name, file] of found) symlinkSync(file, join(tools, name));
  return { PATH: `${w.f('stubs')}:${tools}` };
};

describe('up, check and off', { concurrency: true }, () => {
  test('a first installation: the app runs, the settings are written, check tells what is missing', async (t) => {
    const w = world(t);
    const first = await w.installed('new');
    assert.equal(w.running(), 'new');
    assert.match(first.stdout, /^Stenographer is running\.\nTo type "stenographer": ln -s \S+\/program\/stenographer /m);
    const written = JSON.parse(readFileSync(join(w.base, 'config', 'config.json'), 'utf8'));
    assert.deepEqual(Object.keys(written), ['you', 'languages', 'areas']);
    assert.deepEqual(written.languages, ['es', 'en', 'pl', 'ru']); // the computer's own language first
    for (const path of ['.', 'data', 'config/config.json', 'cache/models/silero_vad.onnx']) assert.equal(statSync(join(w.base, path)).mode & 0o077, 0, path);
    assert.equal(existsSync(join(w.base, 'cache', 'models', 'ready')), true);
    const plist = readFileSync(join(w.home, 'Library', 'LaunchAgents', 'oma.stenographer.plist'), 'utf8');
    assert.ok(plist.includes(`<key>STENOGRAPHER_HOME</key><string>${w.base}</string>`));
    const r = await w.run('check'); // the made-up Hugging Face gave no speaker model, and setting up is the person's
    assert.equal(r.status, 3, r.stdout);
    assert.match(r.stdout, /^ok\s+command$/m);
    assert.match(r.stdout, /^ok\s+app running$/m);
    assert.match(r.stdout, /^YOU\s+microphone/m);
    assert.match(r.stdout, /^YOU\s+speaker model/m);
    assert.doesNotMatch(r.stdout, /^FAIL/m);
  });

  test('an update replaces the app and the program; off keeps the data, off --all takes it', async (t) => {
    const w = world(t);
    await w.installed('old');
    put(join(w.repo, 'src', 'x.ts'), '2\n');
    await w.installed('new');
    assert.equal(w.running(), 'new');
    assert.equal(readFileSync(join(w.base, 'program', 'current', 'src', 'x.ts'), 'utf8'), '2\n');
    assert.equal(existsSync(join(w.base, 'program', 'other.app')), false);
    // After the setup a settings file that is gone stays gone: defaults in its place would record calls again.
    put(join(w.base, 'data', 'setup-done'), '');
    rmSync(join(w.base, 'config', 'config.json'));
    // What Python leaves beside the speech program after a transcription is no change of the program.
    put(join(w.base, 'program', 'current', 'speech', '__pycache__', 'rules.pyc'), '');
    assert.match((await w.installed('new')).stdout, /up to date/);
    assert.equal(existsSync(join(w.base, 'config', 'config.json')), false);
    put(join(w.base, 'config', 'config.json'), '{}');
    put(join(w.base, 'data', 'meetings', 'Work', '2031.03.10 09.00 - Meeting', 'meeting.json'), '{}');
    put(join(w.base, 'data', 'voices.json'), '{"people":{"Bob":[]},"me":[]}');
    const told = await w.run('off', '--all');
    assert.equal(told.status, 1, told.stdout + told.stderr);
    assert.match(told.stdout, /^Nothing was deleted.*\n.*--all --yes.*cannot come back:\n  meetings: 1\n  people with a voice print: 1\n/);
    assert.equal(w.running(), 'new');
    assert.equal(existsSync(join(w.base, 'data', 'voices.json')), true);
    assert.equal((await w.run('off')).status, 0);
    rmSync(w.whisper); // as a download that was cut off leaves it
    // Something still answers on the port; without the app that is no window of its own.
    const checked = (await w.run('check')).stdout;
    assert.match(checked, /^note\s+window page: the app does not run/m);
    assert.match(checked, /^FAIL\s+models: .*Whisper.*run \S+\/program\/stenographer up, which finishes it/m);
    assert.equal(existsSync(join(w.base, 'program')), false);
    assert.equal(existsSync(join(w.base, 'config', 'config.json')), true);
    assert.equal((await w.run('off', '--all', '--yes')).status, 0);
    assert.equal(existsSync(w.base), false);
  });

  test('a folder with other things in it is left alone, by up and by off', async (t) => {
    const w = world(t);
    put(join(w.base, 'data', 'thesis.txt'), 'years of work');
    const up = await w.run('up');
    assert.equal(up.status, 1, up.stdout);
    assert.match(up.stderr, /holds other things/);
    assert.equal((await w.run('off', '--all', '--yes')).status, 1);
    assert.equal(readFileSync(join(w.base, 'data', 'thesis.txt'), 'utf8'), 'years of work');
  });

  test('a downloaded file that is not the expected one does not take its place', async (t) => {
    const w = world(t);
    w.stub('curl', 'while [ $# -gt 0 ]; do [ "$1" != -o ] || echo swapped > "$2"; shift; done');
    const r = await w.run('up');
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /^silero_vad\.onnx is not the file Stenographer expects/m);
    assert.equal(existsSync(join(w.base, 'cache', 'models', 'silero_vad.onnx')), false);
    assert.equal(w.running(), null);
  });

  test('a new app that does not start gives the old one back', async (t) => {
    const w = world(t);
    await w.installed('old');
    put(join(w.repo, 'app', 'program', 'main.swift'), 'crash');
    put(join(w.repo, 'src', 'x.ts'), '2\n');
    const [command, settings] = [marked(w), own(w)];
    const r = await w.run('up');
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /NOT updated.*the old one was started again/);
    assert.equal(readFileSync(w.exe, 'utf8'), 'old');
    assert.equal(w.running(), 'old');
    assert.equal(readFileSync(join(w.program, 'current', 'src', 'x.ts'), 'utf8'), '1\n');
    assert.deepEqual([w.bytes(...COMMAND), w.bytes(...SETTINGS)], [command, settings]);
    assert.match((await w.command('check')).stdout, /^ok\s+command$/m);
  });

  test('a drawing is part of the app; one the new app refuses changes nothing', async (t) => {
    const w = world(t);
    await w.installed('old');
    put(join(w.repo, 'app', 'drawing', 'Icon.svg'), 'two');
    assert.match((await w.installed('old')).stdout, /^Stenographer is running\./m);
    put(join(w.repo, 'app', 'program', 'main.swift'), 'lacking');
    const before = w.asked().length;
    const r = await w.run('up');
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /^Icon\.svg has no drawing named paused; nothing was changed\.$/m);
    assert.doesNotMatch(w.asked().slice(before), /launchctl (bootout|bootstrap|kickstart)|iconutil|codesign/);
    assert.equal(readFileSync(w.exe, 'utf8'), 'old');
    assert.equal(existsSync(join(w.base, 'program', 'other.app')), false);
  });

  test('a busy app is left alone, by up and by off', async (t) => {
    const w = world(t);
    await w.installed('old');
    put(w.f('busy'), '');
    put(join(w.repo, 'app', 'program', 'main.swift'), 'new');
    const [command, settings] = [marked(w), own(w)];
    const before = w.asked().length;
    for (const script of ['up', 'off']) assert.equal((await w.run(script)).status, 75, script);
    assert.doesNotMatch(w.asked().slice(before), /launchctl (bootout|bootstrap|kickstart)|pkill/);
    assert.equal(readFileSync(w.exe, 'utf8'), 'old');
    assert.equal(existsSync(join(w.base, 'program', 'other.app')), false);
    assert.deepEqual([w.bytes(...COMMAND), w.bytes(...SETTINGS)], [command, settings]);
    assert.match((await w.command('check')).stdout, /^ok\s+app running$/m);
  });

  test('a release that is not whole, not signed, from a browser or too new for the system changes nothing', async (t) => {
    const w = world(t);
    const release = w.release('new');
    const refused = async (why: RegExp) => {
      const r = await release.up();
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.stderr, why);
      assert.equal(existsSync(w.base), false);
    };
    w.stub('sw_vers', 'echo 14.3.1');
    await refused(/^Stenographer needs macOS 14\.4 or later\.$/m);
    w.stub('sw_vers', 'echo 14.4');
    put(w.f('browser'), '');
    await refused(/^This release came through a browser, and macOS would not start its app\. Fetch it with curl, as the README says\.$/m);
    rmSync(w.f('browser'));
    w.stub('codesign', 'exit 1');
    await refused(/^Stenographer\.app is not signed as oma\.stenographer\.$/m);
    writeFileSync(join(release.at, 'Stenographer.app', 'Contents', 'MacOS', 'Stenographer'), 'crash');
    await refused(/^This release is not whole: Stenographer\.app\/Contents\/MacOS\/Stenographer is not the file it was made with\. Fetch it again\.$/m);
    rmSync(join(release.at, 'SHA256SUMS'));
    await refused(/^This release is not whole: SHA256SUMS is not there/m);
    rmSync(join(release.at, 'Stenographer.app'), { recursive: true });
    await refused(/^This release is not whole: Stenographer\.app is not there/m);
  });

  test('a release is installed from cache/ and updated with none of Apple\'s tools', async (t) => {
    const w = world(t);
    for (const name of ['swift', 'xcode-select']) w.stub(name, 'exit 1');
    const release = w.release('old', join(w.base, 'cache', 'release'));
    put(join(w.base, 'cache', 'note'), 'whoever unpacked it');
    put(join(release.at, 'note'), 'a file the list does not name');
    mkdirSync(join(w.base, 'empty'));
    const first = await release.up();
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.equal(w.running(), 'old');
    const next = await w.release('new').up();
    assert.equal(next.status, 0, next.stdout + next.stderr);
    assert.equal(w.running(), 'new');
    assert.doesNotMatch(w.asked(), new RegExp(`^(swift|xcode-select|${APPLE.join('|')}) `, 'm'));
    assert.match(w.asked(), /^uv venv .*--managed-python/m);
  });

  /** A release made from the very sources the installed app was built from. */
  const sameSources = (w: ReturnType<typeof world>, version: string) =>
    w.release(version, w.f('release'), readFileSync(join(w.program, 'Stenographer.app', 'Contents', 'Resources', 'source.sha256'), 'utf8'));

  test('a release puts its own app in place of one built from the same sources', async (t) => {
    const w = world(t);
    await w.installed('old');
    const r = await sameSources(w, 'new').up();
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^Stenographer is running\./m);
    assert.equal(readFileSync(w.exe, 'utf8'), 'new');
    assert.equal(w.running(), 'new');
  });

  test('a release whose files are the installed ones restarts nothing', async (t) => {
    const w = world(t);
    const release = w.release('old');
    assert.equal((await release.up()).status, 0);
    const before = w.asked().length;
    assert.match((await release.up()).stdout, /up to date/);
    assert.doesNotMatch(w.asked().slice(before), /launchctl (bootout|bootstrap|kickstart)/);
  });

  test('a working copy does not build over the app of a release with the same sources', async (t) => {
    const w = world(t);
    await w.installed('old');
    assert.equal((await sameSources(w, 'new').up()).status, 0);
    const before = w.asked().length;
    const r = await w.run('up');
    assert.match(r.stdout, /up to date/, r.stderr);
    assert.doesNotMatch(w.asked().slice(before), /swift build|launchctl (bootout|bootstrap|kickstart)/);
    assert.equal(readFileSync(w.exe, 'utf8'), 'new');
  });

  test('a working copy builds its app again after a change of build', async (t) => {
    const w = world(t);
    await w.installed('old');
    const built = () => w.asked().match(/^swift build /gm)!.length;
    const first = built();
    assert.match((await w.installed('old')).stdout, /up to date/);
    assert.equal(built(), first);
    writeFileSync(join(w.repo, 'build'), '# changed\n', { flag: 'a' });
    assert.match((await w.installed('old')).stdout, /^Stenographer is running\./m);
    assert.ok(built() > first);
  });

  test('a Mac runs one: the job of another folder ends up before anything is changed', async (t) => {
    const w = world(t);
    const other = w.f('other');
    const exe = join(other, 'program', 'Stenographer.app', 'Contents', 'MacOS', 'Stenographer');
    put(join(w.home, 'Library', 'LaunchAgents', 'oma.stenographer.plist'), `<plist><dict>\n  <key>ProgramArguments</key><array><string>${exe}</string></array>\n</dict></plist>\n`);
    const refused = async () => {
      const r = await w.run('up');
      assert.equal(r.status, 1, r.stdout);
      assert.equal(r.stderr, `Stenographer stands in ${other} already, and a Mac runs one. Take that one off first, or update it there; nothing was changed.\n`);
      assert.doesNotMatch(w.asked(), /launchctl (bootout|bootstrap|kickstart)/);
      assert.equal(existsSync(w.base), false);
    };
    put(w.f('loaded'), ''); // the job runs, though its app is gone
    await refused();
    rmSync(w.f('loaded'));
    put(exe, 'old');
    await refused();
    // A home with no plist of its own, on a Mac whose launchd runs the other one.
    rmSync(join(w.home, 'Library'), { recursive: true });
    w.stub('launchctl', `[ "$1" != print ] || echo "	program = ${exe}"`);
    await refused();
  });

  test('stenographer up needs no release: it brings a missing model and mends the command; a Node that moved stops nothing', async (t) => {
    const w = world(t);
    const release = w.release('new');
    assert.equal((await release.up()).status, 0);
    rmSync(release.at, { recursive: true });
    rmSync(join(w.base, 'cache', 'models', 'silero_vad.onnx'));
    const before = w.asked().length;
    const mended = await w.command('up');
    assert.equal(mended.status, 0, mended.stdout + mended.stderr);
    assert.match(mended.stdout, /^model: silero_vad\.onnx$[\s\S]*up to date/m);
    assert.doesNotMatch(w.asked().slice(before), /launchctl (bootout|bootstrap|kickstart)/);
    const moved = () => {
      for (const name of COMMAND) writeFileSync(join(w.base, name), readFileSync(join(w.base, name), 'utf8').replaceAll(process.execPath, '/gone/node'));
    };
    moved();
    assert.match((await w.command('check')).stdout, /^FAIL\s+command: run \S+\/program\/stenographer up$/m);
    assert.equal((await w.command('up')).status, 0);
    assert.match((await w.command('check')).stdout, /^ok\s+command$/m);
    moved();
    const none = withoutNode(w);
    const checked = await w.command('check', none);
    assert.equal(checked.status, 1, checked.stdout + checked.stderr);
    assert.match(checked.stdout, /^FAIL\s+node: not found; install Node 22\.18, then run \S+\/program\/stenographer up$/m);
    assert.match((await w.command('up', none)).stderr, /^Stenographer needs, and does not find: Node 22\.18\./m);
    const off = await ran('bash', [join(w.program, 'current', 'off')], { env: { ...w.env, ...none }, cwd: w.base });
    assert.deepEqual([off.status, off.stderr], [1, 'Stenographer is left as it is: without Node it cannot be found out whether it records. Install Node 22.18 and run off again.\n']);
    assert.equal((await ran('bash', [join(w.program, 'current', 'off')], { env: w.env, cwd: w.base })).status, 0);
    assert.equal(existsSync(w.program), false);
  });

  test('the settings stay byte for byte through off, up and an up cut after any of its steps', async (t) => {
    const w = world(t);
    put(join(w.base, '.stenographer'), '');
    put(join(w.base, 'config', 'glossary.txt'), 'Stenographer\n'); // alone: the other file is still written
    await w.installed('old');
    assert.equal(w.bytes('config/glossary.txt')[0], 'Stenographer\n');
    const settings = own(w);
    assert.equal((await w.run('off')).status, 0);
    await w.installed('old');
    assert.deepEqual(w.bytes(...SETTINGS), settings);
    const cuts = ['uv venv*', 'uv pip*', 'curl *silero*', 'swap *', 'launchctl kickstart*'];
    for (const [step, where] of cuts.entries()) {
      // Something for every step to do.
      writeFileSync(join(w.repo, 'speech', 'requirements.txt'), `# ${step}\n`, { flag: 'a' });
      put(join(w.repo, 'src', 'x.ts'), `${step}\n`);
      rmSync(join(w.base, 'cache', 'models', 'silero_vad.onnx'), { force: true });
      w.cut(where);
      const r = await w.run('up');
      assert.doesNotMatch(r.stdout, /Stenographer is running/, where);
      assert.equal(existsSync(w.f('cut')), false, `${where} was not reached`);
      assert.deepEqual(w.bytes(...SETTINGS), settings, where);
    }
    await w.installed('old');
    assert.deepEqual(w.bytes(...SETTINGS), settings);
    // A settings file lost after a meeting stays lost, and check says it.
    put(join(w.base, 'data', 'meetings', 'Work', '2031.03.10 09.00 - Meeting', 'meeting.json'), '{}');
    rmSync(join(w.base, 'config', 'config.json'));
    assert.equal((await w.command('up')).status, 0);
    assert.equal(existsSync(join(w.base, 'config', 'config.json')), false);
    assert.match((await w.command('check')).stdout, /^FAIL\s+settings: \S+\/config\/config\.json is missing$/m);
  });
});
