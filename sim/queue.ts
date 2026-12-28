// What the tests of the queue of voices share: its worlds, its moves and what they compare.
import { openWorld, said } from './world.ts';

type Ends = { after(cleanup: () => void): void };

function must<T>(value: T, what: string): NonNullable<T> {
  if (!value) throw new Error(what);
  return value;
}

const CONFIG = { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }, { name: 'Private', learnVoices: false }] };

export async function world(t: Ends) {
  const made = await openWorld({ config: CONFIG });
  t.after(made.close);
  return made;
}
export type World = Awaited<ReturnType<typeof world>>;

/** A meeting of the others, at its own minute of the day, so that each has its own folder. */
let minute = 0;
export const meeting = (made: World, sentences: ReturnType<typeof said>[]) => made.meeting({ started: `2031-03-09T10:${String(++minute % 60).padStart(2, '0')}:00.000Z`, tracks: { app: sentences } });

export async function seen(made: World) {
  const state = await made.app.screens.ears();
  if ('refused' in state) throw new Error(state.refused);
  return state;
}

/** Answers the question on the screen, and waits until the meetings follow. */
export async function answer(made: World, label: string, asks?: string) {
  const { question } = await seen(made);
  if (!question) throw new Error('no question');
  must(!asks || question.asks === asks, `asked ${question.asks}: ${question.why}`);
  const given = label === 'right' ? question.guess : label === 'other' ? question.other! : label;
  const refused = await made.app.people.ears.answer({ key: question.key, asks: question.asks, guess: question.guess, label: given });
  must(!refused, `refused: ${refused?.refused}`);
  await made.app.people.ears.settled();
  return question;
}

export async function undo(made: World) {
  const { said: sentence } = await seen(made);
  if (!sentence || !('at' in sentence) || !sentence.at) throw new Error(`nothing to take back: ${JSON.stringify(sentence)}`);
  const refused = await made.app.people.ears.undo(sentence.at);
  await made.app.people.ears.settled();
  return refused;
}

const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (!value || typeof value !== 'object') return value;
  const entries = Object.entries(value).map(([key, one]) => [key, sorted(one)] as const).filter(([, one]) => one !== null && !['{}', '[]'].includes(JSON.stringify(one)));
  return Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)));
};

/** Everything under data/ and in the areas' folders, by content and without regard to order, `last` and samples aside. */
export async function kept(made: World) {
  const out: Record<string, unknown> = {};
  const walk = async (folder: string) => {
    for (const { name, kind } of await made.files.list(folder)) {
      const path = `${folder}/${name}`;
      // copies.json notes what was last written into the copies, which are themselves compared.
      if (path === `${made.data}/samples` || path === `${made.data}/lock` || path === `${made.data}/copies.json`) continue;
      if (kind === 'folder') {
        await walk(path);
        continue;
      }
      const text = await made.textOf(path);
      const lines = () => text.split('\n').filter(Boolean).map((line) => JSON.parse(line));
      const value = name.endsWith('.jsonl') ? lines() : name.endsWith('.json') ? JSON.parse(text) : text;
      if (path === `${made.data}/voices.json`) delete value.last;
      out[path.slice(made.root.length)] = sorted(value);
    }
  };
  await walk(made.data);
  await walk(`${made.root}/notes`);
  return sorted(out) as Record<string, unknown>;
}

/** Dan speaks in five meetings; in the first somebody named the voice Bob, so all of them carry that name. */
export async function mistaken(t: Ends, more: Parameters<typeof said>[3] = {}, drawn: number[] = []) {
  const made = await world(t);
  const folders = [await meeting(made, [said('Dan', 1)])];
  await made.app.meetings.nameVoice(folders[0]!, 'app:0', 'Bob');
  made.ids.gives(...drawn);
  for (let number = 2; number <= 5; number++) folders.push(await meeting(made, [said('Dan', 1), said('Dan', 8, undefined, more)]));
  for (const folder of folders.slice(1)) must((await made.speakers(folder)).every((name) => name === 'Bob'), `not all Bob in ${folder}`);
  return { made, folders };
}

/** One voice without a name, in two meetings. */
export async function nameless(t: Ends) {
  const made = await world(t);
  const folders = [await meeting(made, [said('Bob', 1), said('Bob', 8)]), await meeting(made, [said('Bob', 1)])];
  return { made, folders };
}

export type Start = (t: Ends) => Promise<{ made: World; folders: string[] }>;
export const afterNo: Start = async (t) => {
  const found = await mistaken(t);
  await answer(found.made, 'Dan', 'check');
  return found;
};
export const KINDS: [string, Start, string][] = [
  ['who: a name', nameless, 'Carol'],
  ['who: a guest', nameless, '?guest'],
  ['who: several people', nameless, '?several'],
  ['who: not speech', nameless, '?noise'],
  ['who: not sure', nameless, '?dont-know'],
  ['check: right', mistaken, 'right'],
  ['check: no, a name', mistaken, 'Dan'],
  ['check: no, nobody I meet again', mistaken, '?guest'],
  ['check: no, not sure who', mistaken, '?unknown'],
  ['check: cannot tell', mistaken, '?dont-know'],
  ['too: yes', afterNo, 'other'],
  ['too: no', afterNo, 'right'],
];

/** An answer and its undo, stopped at every write: each is all or nothing. */
export async function stoppedAtAnyWrite([, start, label]: (typeof KINDS)[number], t: Parameters<(typeof KINDS)[number][1]>[0]) {
  const { made } = await start(t);
  await seen(made);
  const before = await kept(made);
  await answer(made, label);
  const after = await kept(made);
  await undo(made);
  for (const [step, from, to] of [['answer', before, after], ['undo', after, before]] as const) {
    for (let write = 1; ; write++) {
      if (step === 'undo') await answer(made, label);
      else await seen(made);
      made.files.killAtWrite(write);
      await (step === 'answer' ? answer(made, label) : undo(made)).catch(() => {
        // The program died here; the next one finishes.
      });
      await made.app.people.ears.settled();
      const died = made.files.revive();
      await made.app.people.finishChanges();
      const now = await kept(made);
      const done = JSON.stringify(now) === JSON.stringify(to);
      must(JSON.stringify(now) === JSON.stringify(done ? to : from), `${step}, write ${write}: ${JSON.stringify(now)}`);
      await made.app.screens.ears();
      if ((step === 'answer') === done) must((await undo(made)) === null, `${step}, write ${write}: nothing is left to undo`);
      must(JSON.stringify(await kept(made)) === JSON.stringify(before), `${step}, write ${write}, taken back`);
      if (!died) break;
    }
  }
}
