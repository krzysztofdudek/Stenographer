import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { App } from '../app.ts';

const PAGE = new URL('../page/', import.meta.url);
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', woff2: 'font/woff2' };

type Answer = { status: number; type?: string; body: string | Uint8Array; headers?: Record<string, string | number> };
type Refused = { refused: string; kind: string };

const json = (value: unknown, status = 200): Answer => ({ status, type: 'application/json; charset=utf-8', body: JSON.stringify(value) });
const isRefused = (value: unknown): value is Refused => typeof value === 'object' && value !== null && 'refused' in value;
const refused = ({ refused: error, kind }: Refused) => json({ error }, kind === 'not-found' ? 404 : 400);
const answered = <T>(value: T | Refused, shape: (value: T) => unknown = (one) => one): Answer => (isRefused(value) ? refused(value) : json(shape(value)));

// WebKit, which shows the app's window, plays only what can be read in parts and reports anything else as an unsupported
// source (Chrome does not need this, so it does not show the fault).
function sound(range: string | undefined, wav: Uint8Array): Answer {
  const headers = { 'accept-ranges': 'bytes' };
  const asked = /^bytes=(\d*)-(\d*)$/.exec(range ?? '');
  if (!asked) return { status: 200, type: 'audio/wav', body: wav, headers: { ...headers, 'content-length': wav.length } };
  const start = asked[1] === '' ? Math.max(0, wav.length - Number(asked[2])) : Number(asked[1]);
  const end = asked[1] === '' || asked[2] === '' ? wav.length - 1 : Math.min(Number(asked[2]), wav.length - 1);
  if (start > end || start >= wav.length) return { status: 416, type: 'audio/wav', body: '', headers: { ...headers, 'content-range': `bytes */${wav.length}` } };
  return { status: 206, type: 'audio/wav', body: wav.subarray(start, end + 1), headers: { ...headers, 'content-range': `bytes ${start}-${end}/${wav.length}`, 'content-length': end - start + 1 } };
}

const played = (range: string | undefined, wav: Uint8Array | Refused) => (isRefused(wav) ? refused(wav) : sound(range, wav));

const kept = <T extends object>(value: T | Refused): Answer => {
  if (isRefused(value)) return refused(value);
  return 'changed' in value && 'now' in value ? json({ error: value.changed, now: value.now }, 409) : json(value);
};

async function sent(request: IncomingMessage) {
  let text = '';
  for await (const part of request) text += part;
  const read = text ? JSON.parse(text) : {};
  return { text: (name: string) => (typeof read?.[name] === 'string' ? read[name] as string : ''), value: (name: string): unknown => read?.[name] };
}

async function page(path: string): Promise<Answer | null> {
  const file = path === '/' ? 'index.html' : /^\/([\w-]+(?:\.[\w-]+)*\.(?:css|js|woff2))$/.exec(path)?.[1];
  if (!file) return null;
  try {
    return { status: 200, type: TYPES[file.slice(file.lastIndexOf('.') + 1)]!, body: await readFile(new URL(file, PAGE)) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return null;
  }
}

async function get(app: App, url: URL, range: string | undefined): Promise<Answer> {
  const q = (name: string) => url.searchParams.get(name) ?? '';
  switch (url.pathname) {
    case '/api/areas': return answered(await app.screens.areas());
    case '/api/status': return json(await app.screens.status());
    case '/api/meetings': return json(await app.screens.meetings());
    case '/api/meeting': return answered(await app.screens.meeting(q('id')));
    case '/api/people': return answered(await app.screens.people());
    case '/api/settings': return json(await app.screens.settings());
    case '/api/ears': return answered(await app.screens.ears());
    case '/api/play': return played(range, await app.meetings.sentence(q('id'), q('track') || 'app', Number(q('start')), Number(q('end'))));
    case '/api/sample': return played(range, await app.people.ears.sample(q('clip')));
    case '/api/audio': return played(range, await app.people.ears.audio(q('key')));
    default: return (await page(url.pathname)) ?? json({ error: 'not found' }, 404);
  }
}

async function post(app: App, path: string, request: IncomingMessage): Promise<Answer> {
  const { text: body, value } = await sent(request);
  const queued = async (refusal: Refused | null) => (refusal ? refused(refusal) : answered(await app.screens.ears()));
  const meeting = async (act: (folder: string) => Promise<Answer>) => {
    const found = await app.meetings.byId(body('id'));
    return isRefused(found) ? refused(found) : act(found.folder);
  };
  switch (path) {
    case '/api/meeting/name': return meeting(async (folder) => answered(await app.meetings.nameSpeaker(folder, body('from'), body('to')), (changed) => ({ changed })));
    case '/api/meeting/absent': return meeting(async (folder) => answered(await app.meetings.markAbsent(folder, body('name')), (changed) => ({ changed })));
    case '/api/meeting/delete': return meeting(async (folder) => answered(await app.meetings.delete(folder), (result) => ({ result })));
    case '/api/meeting/move': return meeting(async (folder) => answered(await app.meetings.move(folder, body('area')), (result) => ({ result })));
    case '/api/meeting/retry': return meeting(async (folder) => answered(await app.meetings.handOver(folder), () => ({ ok: true })));
    case '/api/meeting/show': return answered(await app.meetings.show(body('id'), body('what')), () => ({ ok: true }));
    case '/api/person/rename': return answered(await app.people.rename(body('from'), body('to')));
    case '/api/person/forget': return answered(await app.people.forget(body('name')));
    case '/api/settings': return kept(await app.changeSetting(body('version'), value('change')));
    case '/api/settings/open': return answered(await app.meetings.openSettings(), () => ({ ok: true }));
    case '/api/glossary': return typeof value('text') === 'string' ? kept(await app.saveNames(body('version'), body('text'))) : json({ error: 'no list of names was sent' }, 400);
    case '/api/app': return answered(await app.meetings.askApp(body('ask'), body('area')), () => ({ ok: true }));
    case '/api/answer': return queued(await app.people.ears.answer({ key: body('key'), asks: body('asks'), guess: body('guess'), label: body('label') }));
    case '/api/undo': return queued(await app.people.ears.undo(body('at')));
    default: return json({ error: 'not found' }, 404);
  }
}

export function httpDoor(app: App, port: number) {
  async function answer(request: IncomingMessage): Promise<Answer> {
    const url = new URL(request.url ?? '/', 'http://localhost');
    // A web page elsewhere must not read or change meetings through the person's browser (DNS rebinding, cross-site posts).
    const own = [`127.0.0.1:${port}`, `localhost:${port}`];
    const origin = request.headers.origin;
    if (!own.includes(request.headers.host ?? '') || (request.method === 'POST' && origin && !own.includes(origin.replace(/^http:[/][/]/, '')))) return json({ error: 'not from this window' }, 403);
    return request.method === 'POST' ? post(app, url.pathname, request) : get(app, url, request.headers.range);
  }
  const give = (response: ServerResponse, { status, type, body, headers }: Answer) => {
    response.writeHead(status, { ...(type ? { 'content-type': type } : {}), 'cache-control': 'no-store', 'content-security-policy': "frame-ancestors 'none'", ...headers });
    response.end(body);
  };
  const server = createServer((request, response) => {
    // A fault is shown where the person asked, and the page stays up for the next question.
    answer(request).then((ready) => give(response, ready)).catch((error) => give(response, json({ error: (error as Error).message }, 400)));
  });
  return new Promise<'listening' | 'port-taken'>((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) => (error.code === 'EADDRINUSE' ? resolve('port-taken') : reject(error)));
    server.listen(port, '127.0.0.1', () => {
      app.start();
      resolve('listening');
    });
  });
}
