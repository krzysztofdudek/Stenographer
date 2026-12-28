import assert from 'node:assert/strict';
import test from 'node:test';
import { answer, KINDS, kept, meeting, mistaken, nameless, seen, undo, world, type World } from '../../sim/queue.ts';
import { madeSound, said, voiceOf } from '../../sim/world.ts';
import examples from '../messages/page.json' with { type: 'json' };

for (const [kind, start, label] of KINDS)
  test(`an undo leaves everything as before the answer, ${kind}`, async (t) => {
    const { made } = await start(t);
    await seen(made);
    const before = await kept(made);
    const question = await answer(made, label);
    assert.equal(await undo(made), null);
    assert.deepEqual(await kept(made), before);
    assert.equal((await seen(made)).question?.key, question.key, 'the same question stands there again');
    assert.equal(await made.app.meetings.relabelAll(), 0);
  });

test('a deleted meeting still gives back what its answer taught', async (t) => {
  const { made, folders } = await nameless(t);
  const question = await answer(made, 'Carol', 'who');
  const its = folders.find((folder) => question.key.startsWith(JSON.stringify(folder))) ?? folders[1]!;
  const other = folders.find((folder) => folder !== its)!;
  const { id } = await made.meetingAt(its);
  const answered = question.key.startsWith(id) ? its : other;
  await made.app.meetings.delete(answered);
  assert.equal(await undo(made), null);
  assert.deepEqual((await made.library()).people, {});
  assert.deepEqual([...new Set(await made.speakers(folders.find((folder) => folder !== answered)!))], ['Speaker 1']);
  assert.match((await seen(made)).said!.text, /That meeting is deleted\.$/);
});

test('a meeting moved to an area that teaches nothing learns nothing back', async (t) => {
  const { made, folders } = await mistaken(t);
  const question = await answer(made, 'Dan', 'check');
  for (const folder of folders) if (question.key.startsWith((await made.meetingAt(folder)).id)) await made.app.meetings.move(folder, 'Private');
  assert.equal(await undo(made), null);
  const library = await made.library();
  assert.deepEqual([library.people.Dan, library.people.Bob.length], [undefined, 1]);
});

const LATER: [string, (made: World, folder: string) => Promise<unknown>][] = [
  ['its voice named again', (made, folder) => made.app.meetings.nameVoice(folder, 'app:0', 'Erin')],
  ['a renaming', (made) => made.app.people.rename('Carol', 'Erin')],
  ['a forgetting', (made) => made.app.people.forget('Carol')],
  ['learn', (made) => made.app.people.learn()],
];
for (const [what, change] of LATER)
  test(`after ${what} there is nothing to take back`, async (t) => {
    const { made, folders } = await nameless(t);
    const question = await answer(made, 'Carol', 'who');
    const { said: sentence } = await seen(made);
    const folder = question.key.startsWith((await made.meetingAt(folders[0]!)).id) ? folders[0]! : folders[1]!;
    await change(made, folder);
    const refused = await made.app.people.ears.undo((sentence as { at: string }).at);
    assert.equal(refused?.refused, 'Nothing to take back');
    assert.equal((await made.library()).last ?? null, null);
  });

test('after "no, Dan" and one "Dan too" the other voices of Dan carry the name', async (t) => {
  const { made, folders } = await mistaken(t);
  const check = await answer(made, 'Dan', 'check');
  assert.equal(check.why, 'A random check, so that the second number stays honest.');
  const too = await answer(made, 'other', 'too');
  assert.deepEqual([too.guess, too.other], ['Bob', 'Dan']);
  for (const folder of folders) assert.deepEqual([...new Set(await made.speakers(folder))], ['Dan']);
  const state = await seen(made);
  assert.match(state.said!.text, /^This voice was Bob and is Dan now: \d+ lines in \d+ meetings\.$/);
  assert.deepEqual(state.checks, { right: 0, told: 1 });
  assert.deepEqual(state.lines, { named: 9, all: 9 });
  assert.equal(state.question, null);
});

test('learn after "only this line is Dan" leaves Bob\'s share', async (t) => {
  // In the second meeting its second line is drawn, and first of all: the one that sounds like somebody else.
  const { made } = await mistaken(t, { soundsLike: 'Erin', split: 'Dan' }, [1, 999_999, 0, 0]);
  const { question } = await seen(made);
  assert.match(question!.key, /@8\.00-11\.00$/);
  const bob = (await made.library()).people.Bob;
  await answer(made, 'Dan', 'check');
  assert.equal((await seen(made)).said!.text, 'Only this line is Dan; the rest stays Bob.');
  await made.app.people.learn();
  assert.deepEqual((await made.library()).people.Bob, bob);
  assert.equal((await made.library()).people.Dan, undefined);
});

test('an old random answer silences no voice', async (t) => {
  const { made, folders } = await nameless(t);
  const { id } = await made.meetingAt(folders[0]!);
  await made.files.write(`${made.data}/labels.jsonl`, `${JSON.stringify({ key: `${id}@1.00-4.00`, meeting: id, i: 0, track: 'app', voice: `${id}:app:0`, guess: 'Speaker 1', start: 1, end: 4, clip: `${id}/1.00-4.00.wav`, text: 'x', label: '?unknown', check: 'random', at: '2031-03-10T09:00:00.000Z' })}\n`);
  const state = await seen(made);
  assert.equal(state.question?.asks, 'who');
  assert.match(state.question!.why, /^This voice has no name in 2 meetings\. Up to 3 lines wait for it, the most of all\.$/);
});

test('a guest is asked about again when the voice comes in two more meetings', async (t) => {
  const { made } = await nameless(t);
  await answer(made, '?guest', 'who');
  const state = await seen(made);
  assert.deepEqual([state.question, state.left], [null, [{ why: 'guest', voices: 2, lines: 3 }]]);
  made.clock.pass(60_000);
  await meeting(made, [said('Bob', 1)]);
  assert.equal((await seen(made)).question, null, 'one more meeting is not enough');
  await meeting(made, [said('Bob', 1)]);
  assert.equal((await seen(made)).question?.asks, 'who');
});

test('what the screen is given has the shape of the agreement', async (t) => {
  const { made } = await nameless(t);
  const example = examples.cases.find((one) => one.name === 'ears')!.answer as Record<string, any>;
  const state = await seen(made) as Record<string, any>;
  assert.deepEqual(Object.keys(state).sort(), Object.keys(example).sort());
  assert.deepEqual(Object.keys(state.question).sort(), Object.keys(example.question).sort());
});

test('with no change in between, the second question of 500 meetings reads no transcript but the one it shows', async (t) => {
  const made = await world(t);
  const print = (name: string) => ({ model: 'redimnet2-b6-vox2-lm', seconds: 60, embedding: voiceOf(name) });
  for (let number = 0; number < 500; number++) {
    const id = made.ids.next();
    const folder = `${made.data}/meetings/Work/${id}`;
    const line = { i: 0, start: 1, end: 4, at: '2031-03-10T09:00:01.000Z', speaker: 'Speaker 1', author: 'person', track: 'app', voice: 'app:0', lang: 'en', text: `line ${number}` };
    await made.files.write(`${folder}/meeting.json`, JSON.stringify({ id, started: '2031-03-10T09:00:00.000Z', app: 'Microsoft Teams', area: 'Work', status: 'done', tracks: { app: [{ file: 'call.caf', at: 0 }] }, speakers: { 'Speaker 1': 'app:0' } }));
    await made.files.write(`${folder}/Transcript.jsonl`, `${JSON.stringify(line)}\n`);
    await made.files.write(`${folder}/call.caf`, madeSound({ seconds: 5, sentences: [said('Guest', 1)] }));
    await made.files.write(`${made.data}/voices/${id}.json`, JSON.stringify({ voices: { app: { 0: print(`guest ${number % 40}`) } }, turns: {} }));
  }
  await seen(made);
  const read = made.files.read;
  const transcripts: string[] = [];
  made.files.read = (path) => {
    if (path.endsWith('Transcript.jsonl')) transcripts.push(path);
    return read(path);
  };
  const state = await seen(made);
  assert.ok(state.question);
  assert.equal(new Set(transcripts).size, 1, transcripts.join('\n'));
});
