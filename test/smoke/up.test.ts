// up, check and off in a made-up home: a small made-up app and command, and launchctl, swift, uv, curl and the rest
// replaced by scripts. Nothing of this computer's own installation is read, stopped or started.
import { describe, test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as ran } from '../driver/run.ts';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const mac = { skip: process.platform !== 'darwin' && 'the folders are swapped by macOS' };
const put = (file: string, text: string, mode?: number) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); if (mode) chmodSync(file, mode); };

function world(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'stenographer-up-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const f = (name: string) => join(dir, name);
  const repo = f('repo'), stubs = f('stubs'), base = f('moved'), home = f('home');
  mkdirSync(repo, { recursive: true });
  for (const file of ['up', 'check', 'off', 'package.json', 'Package.swift']) copyFileSync(join(REPO, file), join(repo, file));
  cpSync(join(REPO, 'src', 'shared'), join(repo, 'src', 'shared'), { recursive: true });
  for (const file of ['requirements.txt', 'models.py']) cpSync(join(REPO, 'speech', file), join(repo, 'speech', file));
  put(join(repo, 'app', 'program', 'main.swift'), 'new');
  put(join(repo, 'app', 'drawing', 'Icon.svg'), 'one');
  put(join(repo, 'src', 'x.ts'), '1\n');
  put(join(repo, 'src', 'main.ts'), `import { existsSync } from 'node:fs';
if (process.argv[2] === 'busy' && existsSync(${JSON.stringify(f('busy'))})) { console.log('a meeting is being recorded'); process.exit(1); }\n`);
  put(f('asked'), '');
  const stub = (name: string, body = '') => put(join(stubs, name), `#!/bin/sh\necho "${name} $*" >> "${f('asked')}"\n${body}\n`, 0o755);
  for (const name of ['codesign', 'ffmpeg', 'xcode-select', 'sleep', 'iconutil']) stub(name);
  // `uv venv` leaves a Python behind; the made-up Hugging Face hands the speaker model to nobody.
  put(f('python'), '#!/bin/sh\ncase "$*" in *speaker-diarization*) exit 1;; esac\n', 0o755);
  stub('uv', `if [ "$1" = venv ]; then for d; do :; done; mkdir -p "$d/bin"; cp "${f('python')}" "$d/bin/python"; fi`);
  stub('defaults', 'printf \'(\\n    "es-ES",\\n    "en-ES"\\n)\\n\'');
  // A made-up download is one word, and has the sum that `up` wants of the file in its place.
  stub('shasum', `for f; do :; done
if [ -f "$f" ] && [ "$(cat "$f")" = model ]; then n="\${f#*/cache/models/}"; awk -v n="\${n%.part}" 'NF == 2 && $2 == n { print $1 "  -" }' "${join(repo, 'up')}"; else exec /usr/bin/shasum "$@"; fi`);
  // The made-up app is one word; run, it is the program of that name.
  for (const name of ['new', 'old', 'crash']) stub(name);
  stub('lacking', 'echo "Icon.svg has no drawing named paused"; exit 1');
  stub('uname', '[ "$1" = -m ] && echo arm64 || echo Darwin');
  stub('curl', 'while [ $# -gt 0 ]; do [ "$1" != -o ] || { case "$2" in /dev/null) ;; *) echo model > "$2";; esac; }; shift; done');
  stub('git', 'case "$1" in clone) for d; do :; done; mkdir -p "$d"; echo code > "$d/hubconf.py";; -C) [ "$3" != rev-parse ] || exit 1;; esac');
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
  const env = { HOME: home, STENOGRAPHER_HOME: base, PATH: `${stubs}:${dirname(process.execPath)}:/usr/bin:/bin` };
  put(join(home, '.cache', 'huggingface', 'token'), 'made-up\n');
  const whisper = join(home, '.cache', 'huggingface', 'hub', 'models--mlx-community--whisper-large-v3-mlx', 'snapshots', '49e6aa286ad60c14352c404340ded53710378a11', 'weights.npz');
  put(whisper, 'made-up');
  const run = (script: string, ...args: string[]) => ran('bash', [join(repo, script), ...args], { env, cwd: dir });
  return {
    repo, base, home, exe, f, run, stub, whisper,
    asked: () => readFileSync(f('asked'), 'utf8'),
    running: () => (existsSync(f('pid')) ? readFileSync(f('running'), 'utf8').trim() : null),
    installed: async (version: string) => { put(join(repo, 'app', 'program', 'main.swift'), version); const r = await run('up'); assert.equal(r.status, 0, r.stdout + r.stderr); return r; },
  };
}

describe('up, check and off', { concurrency: true }, () => {
  test('a first installation: the app runs, the settings are written, check tells what is missing', mac, async (t) => {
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

  test('an update replaces the app and the program; off keeps the data, off --all takes it', mac, async (t) => {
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
    assert.match(checked, /^FAIL\s+models: .*Whisper.*run up, which finishes it/m);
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

  test('a new app that does not start gives the old one back', mac, async (t) => {
    const w = world(t);
    await w.installed('old');
    put(join(w.repo, 'app', 'program', 'main.swift'), 'crash');
    const r = await w.run('up');
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /NOT updated.*the old one was started again/);
    assert.equal(readFileSync(w.exe, 'utf8'), 'old');
    assert.equal(w.running(), 'old');
  });

  test('a drawing is part of the app; one the new app refuses changes nothing', mac, async (t) => {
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

  test('a busy app is left alone, by up and by off', mac, async (t) => {
    const w = world(t);
    await w.installed('old');
    put(w.f('busy'), '');
    put(join(w.repo, 'app', 'program', 'main.swift'), 'new');
    const before = w.asked().length;
    for (const script of ['up', 'off']) assert.equal((await w.run(script)).status, 75, script);
    assert.doesNotMatch(w.asked().slice(before), /launchctl (bootout|bootstrap|kickstart)|pkill/);
    assert.equal(readFileSync(w.exe, 'utf8'), 'old');
    assert.equal(existsSync(join(w.base, 'program', 'other.app')), false);
  });
});
