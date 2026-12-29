// The page server of the shipped program, on made-up meetings in a made-up home. Nothing asks it for the app's state,
// which on a Mac would be read from this computer's own launchd.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, start } from '../driver/run.ts';
import examples from '../messages/page.json' with { type: 'json' };

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const MODEL = 'redimnet2-b6-vox2-lm';
const print = (at: number) => ({ embedding: Array.from({ length: 4 }, (_, i) => (i === at ? 1 : 0)), seconds: 30, model: MODEL });
/** 4 ms of a tone, as ffmpeg's WAV: 16 kHz, one channel, 16 bits. */
const SOUND = Buffer.alloc(44 + 128);
SOUND.write('RIFF');
SOUND.writeUInt32LE(SOUND.length - 8, 4);
SOUND.write('WAVEfmt ', 8);
[16, 0x00010001, 16000, 32000, 0x00100002].forEach((value, i) => SOUND.writeUInt32LE(value, 16 + i * 4));
SOUND.write('data', 36);
SOUND.writeUInt32LE(128, 40);
for (let i = 0; i < 64; i++) SOUND.writeInt16LE(i % 8 < 4 ? 8000 : -8000, 44 + i * 2);
const freePort = () => new Promise<number>((done) => {
  const server = createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address() as { port: number };
    server.close(() => done(port));
  });
});

async function served(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'stenographer-page-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const put = (file: string, content: string | Buffer) => {
    mkdirSync(dirname(join(home, file)), { recursive: true });
    writeFileSync(join(home, file), content);
  };
  put('config/config.json', JSON.stringify({ you: 'Alice', areas: [{ name: 'Work', folder: join(home, 'copies') }, { name: 'Private', learnVoices: false }] }));
  const meeting = (id: string, folder: string, title: string, voices: string[]) => {
    const lines = voices.map((voice, i) => ({ i, start: 1 + i * 5, end: 5 + i * 5, at: '2031-03-10T09:00:00.000Z', speaker: `Speaker ${i + 1}`, author: 'person', track: 'app', voice, lang: 'en', text: `Voice ${i + 1}.` }));
    put(`data/meetings/Work/${folder}/Transcript.jsonl`, lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
    put(`data/meetings/Work/${folder}/meeting.json`, JSON.stringify({ id, title, started: '2031-03-10T09:00:00.000Z', ended: '2031-03-10T09:33:00.000Z', app: 'Microsoft Teams', area: 'Work', tracks: { app: [] }, status: 'done', speakers: Object.fromEntries(lines.map((line) => [line.speaker, line.voice])) }));
    put(`data/voices/${id}.json`, JSON.stringify({ voices: { app: Object.fromEntries(voices.map((voice, i) => [voice.slice(4), print(i)])) }, turns: {} }));
    for (const line of lines) put(`data/samples/${id}/${line.start.toFixed(2)}-${line.end.toFixed(2)}.wav`, SOUND);
  };
  meeting('M1', '2031.03.10 09.00 - Two', 'Two', ['app:1', 'app:2']);
  // Run as installed: the app starts program/current/src/main.ts under its home.
  cpSync(join(REPO, 'src'), join(home, 'program/current/src'), { recursive: true });
  cpSync(join(REPO, 'package.json'), join(home, 'program/current/package.json'));
  const main = join(home, 'program/current/src/main.ts');
  const env = { HOME: home, STENOGRAPHER_HOME: home, PATH: '/usr/bin:/bin' };
  const server = async (answers?: (line: string) => string | null) => {
    const port = await freePort();
    const up = await start(process.execPath, [main, 'ui', '--port', String(port), ...answers ? ['--owned'] : []], { env, answers });
    t.after(up.end);
    const base = `http://127.0.0.1:${port}`;
    const get = async (path: string) => (await fetch(`${base}${path}`)).json() as Promise<any>;
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
    return { base, get, post, said: up.said };
  };
  const read = (file: string) => JSON.parse(readFileSync(join(home, file), 'utf8'));
  const command = async (...words: string[]) => {
    const ran = await run(process.execPath, [main, ...words], { cwd: home, env });
    return [ran.status, (ran.stdout + ran.stderr).trim()] as const;
  };
  return { server, read, command, home };
}

/** The cases of the settings and of asking in test/messages/page.json, on a server that is the app's own. */
async function settingsAndAsks(home: string, { base, get }: { base: string; get(path: string): Promise<any> }, refuses: (why: string | null) => void) {
  const cases = examples.cases.filter((one) => /^\/api\/(settings$|glossary|app)/.test(one.path));
  const names = '# Names and terms to be spelled right, one per line.\nStenographer\n';
  const reset = () => {
    writeFileSync(join(home, 'config/config.json'), JSON.stringify({ you: 'Alice', languages: ['pl', 'en'], areas: [{ name: 'Work', folder: '~/notes/work' }, { name: 'Private', learnVoices: false }] }));
    writeFileSync(join(home, 'config/glossary.txt'), names);
  };
  mkdirSync(join(home, 'notes/work'), { recursive: true });
  for (const one of cases) {
    reset();
    const now = await get('/api/settings');
    const versions: Record<string, string> = { '<hash of config.json>': now.version, '<hash of glossary.txt>': now.glossary.version, '<an older hash>': 'older' };
    refuses(one.path === '/api/app' ? (one.answer as { error?: string }).error ?? null : null);
    const sent = one.sent && JSON.stringify(one.sent, (_, value) => versions[value as string] ?? value);
    const answer = await fetch(`${base}${one.path}`, { method: one.method, body: sent });
    const given = await answer.json() as any;
    assert.equal(answer.status, one.status, `${one.name}: ${JSON.stringify(given)}`);
    // The versions are hashes of what the files hold after the case.
    const after = await get('/api/settings');
    const expected = JSON.parse(JSON.stringify(one.answer), (_, value) => (value === '<hash of config.json>' ? after.version : value === '<hash of glossary.txt>' ? after.glossary.version : value));
    assert.deepEqual(given, expected, one.name);
  }
}

test('the page server gives the page, the meetings and the people, names voices heard, takes settings and asks, and keeps other pages out', async (t) => {
  const { server, read, home } = await served(t);
  let refusal: string | null = null;
  const asked: unknown[] = [];
  const { base, get, post, said } = await server((line) => {
    if (!line.startsWith('{')) return null;
    const { n, ...what } = JSON.parse(line);
    asked.push(what);
    return JSON.stringify(refusal ? { n, refused: refusal } : { n, ok: true });
  });
  assert.ok(said.startsWith(base), said);
  const front = await fetch(`${base}/`);
  assert.equal(front.status, 200);
  assert.equal(front.headers.get('content-security-policy'), "frame-ancestors 'none'", 'no other page frames this one');
  assert.deepEqual((await get('/api/areas')), { you: 'Alice', areas: [{ name: 'Work', copy: true, learns: true }, { name: 'Private', copy: false, learns: false }] });
  assert.deepEqual((await get('/api/meetings')).map((one: any) => [one.title, one.area, one.minutes]), [['Two', 'Work', 33]]);
  assert.deepEqual(Object.keys((await get('/api/meeting?id=M1')).share).sort(), ['Speaker 1', 'Speaker 2']);

  // WebKit plays only what can be read in parts.
  const part = await fetch(`${base}/api/sample?clip=M1/1.00-5.00.wav`, { headers: { range: 'bytes=2-5' } });
  assert.deepEqual([part.status, part.headers.get('content-range'), Buffer.from(await part.arrayBuffer())], [206, `bytes 2-5/${SOUND.length}`, SOUND.subarray(2, 6)]);
  const whole = await fetch(`${base}/api/sample?clip=M1/1.00-5.00.wav`);
  assert.deepEqual([whole.headers.get('accept-ranges'), Buffer.from(await whole.arrayBuffer())], ['bytes', SOUND]);

  // The numbers of the unnamed move as soon as one voice gets a name: each answer still lands on its own voice.
  const question = async () => (await get('/api/ears')).question;
  const answer = ({ key, asks, guess }: any, label: string) => post('/api/answer', { key, asks, guess, label });
  const first = await question();
  assert.equal((await answer(first, 'Carol')).status, 200);
  const second = await question();
  assert.notEqual(first.key, second.key);
  assert.equal((await answer(second, 'Dan')).status, 200);
  // An answer is given back before the meetings follow it.
  while ((await get('/api/ears')).writing);
  const voiceOf = (key: string) => (key.endsWith('@1.00-5.00') ? 'app:1' : 'app:2');
  assert.deepEqual(read('data/meetings/Work/2031.03.10 09.00 - Two/meeting.json').manual, { [voiceOf(first.key)]: 'Carol', [voiceOf(second.key)]: 'Dan' });
  assert.deepEqual((await get('/api/people')).people.map((one: any) => [one.name, one.samples, one.meetings.length]).sort(), [['Carol', 1, 1], ['Dan', 1, 1]]);
  assert.equal((await answer(first, 'Speaker 7')).status, 400, 'a number is no name');
  assert.equal((await post('/api/meeting/delete', { id: 'M1' }, { origin: 'http://elsewhere.example' })).status, 403, 'another web page changes nothing');
  assert.equal((await get('/api/meetings')).length, 1);

  await settingsAndAsks(home, { base, get }, (why) => { refusal = why; });
  assert.deepEqual(asked, [{ ask: 'record', area: 'Work' }, { ask: 'record', area: 'Work' }]);
});

test('the command names, lists, moves and deletes, keeps to STENOGRAPHER_HOME, and says what it refuses', async (t) => {
  const { command, home } = await served(t);
  const folder = join(realpathSync(home), 'data/meetings/Work/2031.03.10 09.00 - Two');
  assert.deepEqual(await command('list'), [0, `done         ${join(home, 'data/meetings/Work/2031.03.10 09.00 - Two')}`]);
  assert.deepEqual(await command('name', folder, 'Speaker 1', 'Carol'), [0, '1 meetings named again']);
  assert.deepEqual(await command('person', 'rename', 'Carol', 'Erin'), [0, 'renamed: 0 samples, 1 meetings named again']);
  assert.deepEqual(await command('absent', folder, 'Alice'), [1, 'stenographer: Alice is you: your voice comes from your microphone']);
  assert.deepEqual(await command('move', folder, 'Private'), [0, 'moved']);
  assert.deepEqual(await command('delete', folder.replace('/Work/', '/Private/')), [0, 'deleted']);
});
