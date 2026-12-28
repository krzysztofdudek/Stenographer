// `release` in a made-up repository with a made-up gh, and the archive of a release in a made-up home: the one
// STENOGRAPHER_RELEASE names, or a small one made here. Nothing is sent anywhere, and nothing of this computer's own
// installation is read, stopped or started.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { run } from '../driver/run.ts';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const mac = { skip: process.platform !== 'darwin' && 'a release is made and installed on a Mac' };
const put = (file: string, text: string, mode?: number) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); if (mode) chmodSync(file, mode); };
const sha = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const temporary = (t: TestContext) => {
  const dir = mkdtempSync(join(tmpdir(), 'stenographer-release-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

/** What the headers of a ustar archive say, in their order. */
function entries(archive: Buffer) {
  const bytes = gunzipSync(archive);
  const out: { name: string; uid: number; gid: number; time: number; owner: string; type: string }[] = [];
  for (let at = 0; bytes[at]; ) {
    const field = (from: number, length: number) => bytes.toString('utf8', at + from, at + from + length).replace(/\0.*$/s, '').trim();
    const octal = (from: number, length: number) => parseInt(field(from, length) || '0', 8);
    out.push({ name: [field(345, 155), field(0, 100)].filter(Boolean).join('/').replace(/\/$/, ''), uid: octal(108, 8), gid: octal(116, 8), time: octal(136, 12), owner: field(265, 32) + field(297, 32), type: field(156, 1) });
    at += 512 * (1 + Math.ceil(octal(124, 12) / 512));
  }
  return out;
}

const CHANGES = '- You can install it from a ready app.';
const SEEN = 'Installed with the lines above, macOS asks three things.';
const changelog = (top: string) => `# Changelog\n\n## ${top}\n\n${CHANGES}\n\n## 0.0.9\n\n- Older.\n`;
const readme = (says: string) => `# Stenographer\n\n## What macOS says the first time\n\n${says}\n\n## Limits\n\nSome.\n`;
const PACKED = ['src/main.ts', 'speech/main.py', 'package.json', 'up', 'check', 'off', 'plugin/plugin.json', '.claude-plugin/marketplace.json', '.cursor-plugin/marketplace.json', 'LICENSE', 'THIRD-PARTY.md'];

test('release lays a draft, refuses what it must, and publishes only the archive with the typed sum', mac, async (t) => {
  const dir = temporary(t);
  const f = (name: string) => join(dir, name);
  const repo = f('repo'), stubs = f('stubs'), gh = f('gh');
  mkdirSync(gh);
  for (const file of PACKED) put(join(repo, file), `${file}\n`);
  put(join(repo, 'package.json'), '{\n  "version": "0.1.0"\n}\n');
  put(join(repo, 'CHANGELOG.md'), changelog('Unreleased'));
  put(join(repo, 'README.md'), readme('(not seen yet)'));
  copyFileSync(join(REPO, 'release'), join(repo, 'release'));
  put(join(repo, 'build'), `#!/bin/sh\nmkdir -p "$1/Stenographer.app/Contents/MacOS" && echo app > "$1/Stenographer.app/Contents/MacOS/Stenographer"\n`, 0o755);
  // Stands for the whole suite, and keeps the archive it is asked to try.
  put(join(repo, 'test', 'run.mjs'), `import { copyFileSync, existsSync } from 'node:fs';
const given = process.env.STENOGRAPHER_RELEASE;
if (given) copyFileSync(given, ${JSON.stringify(f('tried'))});
process.exit(existsSync(given ? ${JSON.stringify(f('trial-red'))} : ${JSON.stringify(f('tests-red'))}) ? 1 : 0);\n`);
  put(join(stubs, 'swift'), '#!/bin/sh\n', 0o755);
  put(join(stubs, 'gh'), `#!/bin/sh
g="${gh}"; echo "$*" >> "$g/asked"
case "$1 $2" in
"run list") cat "$g/linux" ;;
"release view") case "$*" in *isDraft*) [ -f "$g/draft" ] || { echo "release not found" >&2; exit 1; }; cat "$g/draft" ;; *) cat "$g/target" ;; esac ;;
"release create") echo true > "$g/draft"; cp "$4" "$g/archive"; cp "$5" "$g/sum"; while [ $# -gt 0 ]; do [ "$1" != --target ] || echo "$2" > "$g/target"; shift; done ;;
"release delete") rm "$g/draft" "$g/archive" ;;
"release download") while [ $# -gt 0 ]; do case "$1" in --pattern) p="$2" ;; --dir) d="$2" ;; esac; shift; done; cp "$g/archive" "$d/$p" ;;
"release edit") echo false > "$g/draft"; while [ $# -gt 0 ]; do [ "$1" != --notes-file ] || cp "$2" "$g/notes"; shift; done ;;
esac\n`, 0o755);
  const env = {
    HOME: f('home'), TMPDIR: dir, PATH: `${stubs}:${dirname(process.execPath)}:/usr/bin:/bin`, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Alice', GIT_AUTHOR_EMAIL: 'alice@example.com', GIT_COMMITTER_NAME: 'Alice', GIT_COMMITTER_EMAIL: 'alice@example.com',
  };
  const shell = async (script: string) => {
    const r = await run('bash', ['-ec', script], { env, cwd: repo });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const release = (...words: string[]) => run('bash', [join(repo, 'release'), ...words], { env, cwd: dir });
  const asked = () => (existsSync(join(gh, 'asked')) ? readFileSync(join(gh, 'asked'), 'utf8') : '');
  const linux = (said: string) => writeFileSync(join(gh, 'linux'), `${said}\n`);
  const refused = async (why: string | RegExp, ...words: string[]) => {
    const before = asked().length;
    const r = await release(...words.length ? words : ['0.1.0']);
    assert.equal(r.status, 1, `${why}: ${r.stdout}${r.stderr}`);
    if (typeof why === 'string') assert.equal(r.stderr.trim().split('\n').at(-1), `release: ${why}`);
    else assert.match(r.stderr, why);
    assert.doesNotMatch(asked().slice(before), /^release (create|delete|edit)/m, String(why));
  };
  linux('completed success');
  await shell('git init -q -b main . && git add -A && git commit -qm one && git clone -q --bare . ../origin.git && git remote add origin ../origin.git');

  await refused('the top part of CHANGELOG.md is Unreleased, not 0.1.0');
  put(join(repo, 'CHANGELOG.md'), changelog('0.1.0'));
  await refused('there are files that are not committed');
  await shell('git commit -qam two');
  await refused(/^release: commit \w{7} is not the newest of main$/m);
  const commit = await shell('git push -q origin main && git rev-parse HEAD');
  const short = commit.slice(0, 7);
  await refused('package.json says 0.1.0, not 0.2.0', '0.2.0');
  for (const [said, why] of [['completed failure', `the tests on Linux are red for commit ${short}`], ['null null', `there are no tests on Linux for commit ${short}`], ['in_progress ', `the tests on Linux are still running for commit ${short}`]] as const) {
    linux(said);
    await refused(why);
  }
  linux('completed success');
  put(f('tests-red'), '');
  await refused('the tests on macOS or the law are red');
  rmSync(f('tests-red'));
  put(f('trial-red'), '');
  await refused('the archive does not work in a made-up home');
  rmSync(f('trial-red'));
  await refused('there is no draft of v0.1.0', '0.1.0', '--publish', '0'.repeat(64));

  const first = await release('0.1.0');
  assert.equal(first.status, 0, first.stdout + first.stderr);
  const archive = readFileSync(join(gh, 'archive'));
  const sum = sha(archive);
  assert.equal(first.stdout.replace(/https:\S+/, '<the releases page>'), `commit ${short} is on main, and its tests on Linux are green
tests on macOS and the law: green
up, check and off work from the archive in a made-up home
draft    <the releases page>   (only who may write there sees it)
sha256   ${sum}
Install from this draft on a Mac: gh release download v0.1.0 -R krzysztofdudek/Stenographer
Then: ./release 0.1.0 --publish ${sum}
`);
  assert.deepEqual(readFileSync(f('tried')), archive);
  assert.equal(readFileSync(join(gh, 'sum'), 'utf8'), `${sum}  stenographer-0.1.0-macos-arm64.tar.gz\n`);
  assert.equal(readFileSync(join(gh, 'target'), 'utf8').trim(), commit);
  const packed = entries(archive);
  const files = packed.filter(({ type }) => type === '0').map(({ name }) => name);
  assert.deepEqual(files, ['SHA256SUMS', 'Stenographer.app/Contents/MacOS/Stenographer', ...PACKED].map((name) => `stenographer-0.1.0/${name}`).sort());
  assert.deepEqual(packed.map(({ name }) => name), packed.map(({ name }) => name).sort());
  assert.deepEqual([...new Set(packed.map(({ uid, gid, owner, time }) => `${uid} ${gid} ${owner} ${time}`))], [`0 0  ${await shell('git show -s --format=%ct HEAD')}`]);

  // The same build packs into the same bytes, and takes the old draft's place.
  // Each test and build runs behind RELEASE_RUN, whose words are taken as a shell takes them.
  put(join(stubs, 'turn'), `#!/bin/sh\necho "$2|$4 $5 in $(basename "$PWD")" >> "${f('turns')}"; shift 3; exec "$@"\n`, 0o755);
  Object.assign(env, { RELEASE_RUN: 'turn --what "before a release" --' });
  const again = await release('0.1.0');
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /^the draft of v0\.1\.0 that was there is replaced$/m);
  assert.equal(sha(readFileSync(join(gh, 'archive'))), sum);
  assert.match(readFileSync(f('turns'), 'utf8'), /^before a release\|node test\/run\.mjs in clone\nbefore a release\|swift run in clone\nbefore a release\|\S+\/clone\/build \S+ in clone\nbefore a release\|node test\/run\.mjs in clone\n$/);

  await refused(`the draft holds another archive, with the sum ${sum}; nothing was published`, '0.1.0', '--publish', '0'.repeat(64));
  const target = readFileSync(join(gh, 'target'), 'utf8');
  writeFileSync(join(gh, 'target'), `${'1'.repeat(40)}\n`);
  await refused(`the draft's commit ${'1'.repeat(40)} is not in main any more`, '0.1.0', '--publish', sum);
  writeFileSync(join(gh, 'target'), target);
  await refused('"What macOS says the first time" in README.md is still (not seen yet)', '0.1.0', '--publish', sum);
  put(join(repo, 'README.md'), readme(SEEN));
  await shell('git commit -qam three && git push -q origin main');
  const published = await release('0.1.0', '--publish', sum);
  assert.equal(published.status, 0, published.stderr);
  assert.equal(published.stdout, `the draft holds that archive\nv0.1.0 is public, at commit ${short}\n`);
  assert.match(asked(), /^release edit v0\.1\.0 .*--draft=false/m);
  assert.equal(readFileSync(join(gh, 'notes'), 'utf8'), `\n${CHANGES}\n\n## What macOS says the first time\n\nInstalled with the download lines of the README, macOS asks three things.\n`);
  await refused('v0.1.0 is out already; a mistake in it gets the next number');
});

/** A small release as `release` packs one, with a program of the system for its app. */
async function small(dir: string) {
  const from = join(dir, 'made', 'stenographer-0.0.0');
  for (const name of ['up', 'check', 'off', 'package.json', 'src', 'speech']) cpSync(join(REPO, name), join(from, name), { recursive: true, filter: (file) => !file.endsWith('__pycache__') });
  put(join(from, 'Stenographer.app', 'Contents', 'Info.plist'), '<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>oma.stenographer</string><key>CFBundleExecutable</key><string>Stenographer</string></dict></plist>\n');
  put(join(from, 'Stenographer.app', 'Contents', 'Resources', 'source.sha256'), 'small\n');
  const archive = join(dir, 'small.tar.gz');
  const made = await run('bash', ['-ec', `mkdir -p Stenographer.app/Contents/MacOS && cp /usr/bin/true Stenographer.app/Contents/MacOS/Stenographer
codesign --force --sign - --identifier oma.stenographer --requirements '=designated => identifier "oma.stenographer"' Stenographer.app 2>/dev/null
find . -type f | sed 's|^\\./||' | while IFS= read -r f; do shasum -a 256 "$f"; done > ../sums && mv ../sums SHA256SUMS
tar -czf "${archive}" -C .. stenographer-0.0.0`], { env: process.env, cwd: from });
  assert.equal(made.status, 0, made.stderr);
  return archive;
}

test('a release installs, updates, is looked at and taken away, and calls none of Apple\'s tools', mac, async (t) => {
  const dir = temporary(t);
  const f = (name: string) => join(dir, name);
  const archive = process.env.STENOGRAPHER_RELEASE || await small(dir);
  const stubs = f('stubs'), home = f('home'), base = join(home, '.oma', 'stenographer');
  mkdirSync(f('unpacked'));
  const unpacked = await run('tar', ['-xzf', archive, '-C', f('unpacked'), '--strip-components', '1'], { env: process.env, cwd: dir });
  assert.equal(unpacked.status, 0, unpacked.stderr);

  // Downloads are one word each, so `up` in the unpacked release is told their sums.
  const release = f('unpacked');
  const listed = (file: string, before: string) => {
    const sums = readFileSync(join(release, 'SHA256SUMS'), 'utf8');
    assert.ok(sums.includes(`${sha(before)}  ${file}\n`), `${file} is not in SHA256SUMS as it lies there`);
    writeFileSync(join(release, 'SHA256SUMS'), sums.replace(`${sha(before)}  ${file}\n`, `${sha(readFileSync(join(release, file)))}  ${file}\n`));
  };
  const up = readFileSync(join(release, 'up'), 'utf8');
  const code = sha('code\n');
  writeFileSync(join(release, 'up'), up.replace(/^[0-9a-f]{64}(?=  \S)/gm, sha('model\n')).replace(/^redim_sha=\w+$/m, `redim_sha=${sha(`${code}  hubconf.py\n${code}  redimnet2/__init__.py\n`)}`));
  listed('up', up);
  // The command asks launchd by its full path, which the PATH does not reach: it is told the made-up one too, so that the
  // Stenographer of this computer is never asked.
  const main = readFileSync(join(release, 'src', 'main.ts'), 'utf8');
  assert.ok(main.includes("'/bin/launchctl'"));
  writeFileSync(join(release, 'src', 'main.ts'), main.replace("'/bin/launchctl'", JSON.stringify(join(stubs, 'launchctl'))));
  listed('src/main.ts', main);

  put(f('called'), '');
  put(f('swaps'), '');
  const stub = (name: string, body = '') => put(join(stubs, name), `#!/bin/sh\n${body}\n`, 0o755);
  for (const name of ['git', 'swift', 'python3', 'xcrun', 'xcode-select']) stub(name, `echo ${name} "$@" >> "${f('called')}"; exit 1`);
  stub('ffmpeg');
  stub('sleep');
  stub('defaults', 'exit 1');
  put(f('python'), `#!/bin/sh\ncase "$*" in *speaker-diarization*) exit 1;; *renamex_np*) echo swapped >> "${f('swaps')}"; mv "$4" "$4.t" && mv "$5" "$4" && mv "$4.t" "$5";; esac\n`, 0o755);
  stub('uv', `if [ "$1" = venv ]; then for d; do :; done; mkdir -p "$d/bin"; cp "${f('python')}" "$d/bin/python"; fi`);
  stub('curl', `out=; url=; while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift;; http*) url="$1";; esac; shift; done
case "$out $url" in "/dev/null "*) ;; *" "*/archive/*) r="${f('code')}"; mkdir -p "$r/x/redimnet2"; echo code > "$r/x/hubconf.py"; echo code > "$r/x/redimnet2/__init__.py"; tar -czf "$out" -C "$r" x;; *) echo model > "$out";; esac`);
  stub('launchctl', `case "$1" in
print) [ -f "${f('loaded')}" ] || exit 113 # what launchd says of a job it does not have
  echo >> "${f('looks')}"; n=$(wc -l < "${f('looks')}" | tr -d ' '); read -r p < "${f('pid')}"
  printf '{"pid":%s,"updated":"%s.%sZ","recording":null,"transcribing":null,"queued":[],"microphone":"allowed","accessibility":"allowed","paused":false,"lastError":"","setupDone":false,"page":"answers"}' "$p" "$(date -u +%Y-%m-%dT%H:%M:%S)" "$n" > "${join(base, 'data', 'status.json')}"
  echo "	pid = $p" ;;
kickstart|bootstrap) : > "${f('loaded')}"; echo >> "${f('starts')}"; wc -l < "${f('starts')}" | tr -d ' ' > "${f('pid')}" ;;
bootout) rm -f "${f('loaded')}" ;;
esac`);
  put(join(home, '.cache', 'huggingface', 'hub', 'models--mlx-community--whisper-large-v3-mlx', 'snapshots', '49e6aa286ad60c14352c404340ded53710378a11', 'weights.npz'), 'made-up');
  const env = { HOME: home, TMPDIR: dir, PATH: `${stubs}:${dirname(process.execPath)}:/usr/bin:/bin` };
  const script = (file: string) => run('bash', [file], { env, cwd: dir });

  const first = await script(join(release, 'up'));
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.match(first.stdout, /^Stenographer is running\.$/m);
  const drawn = await run(join(base, 'program', 'Stenographer.app', 'Contents', 'MacOS', 'Stenographer'), ['--icon', f('icons')], { env, cwd: dir });
  assert.equal(drawn.status, 0, drawn.stdout + drawn.stderr);
  assert.equal(readFileSync(f('swaps'), 'utf8'), '');

  // An update: the same release with one file of the program changed.
  const before = readFileSync(join(release, 'package.json'), 'utf8');
  writeFileSync(join(release, 'package.json'), `${before}\n`);
  listed('package.json', before);
  const next = await script(join(release, 'up'));
  assert.equal(next.status, 0, next.stdout + next.stderr);
  assert.match(next.stdout, /^Stenographer is running\.$/m);
  assert.equal(readFileSync(f('swaps'), 'utf8'), 'swapped\n');
  assert.equal(readFileSync(join(base, 'program', 'current', 'package.json'), 'utf8'), `${before}\n`);

  const checked = await run('bash', [join(base, 'program', 'stenographer'), 'check'], { env, cwd: dir });
  assert.equal(checked.status, 3, checked.stdout + checked.stderr);
  assert.doesNotMatch(checked.stdout, /^FAIL/m);
  const off = await script(join(base, 'program', 'current', 'off'));
  assert.equal(off.status, 0, off.stdout + off.stderr);
  assert.equal(existsSync(join(base, 'program')), false);
  assert.equal(existsSync(join(base, 'config', 'config.json')), true);
  assert.equal(readFileSync(f('called'), 'utf8'), '');
});
