import assert from 'node:assert/strict';
import test from 'node:test';
import { whyBusy } from '../../src/meetings/domain/busy.ts';
import { statusState } from '../../src/meetings/screens/meetings.state.ts';
import { candidatesOf, toKeep, type Candidate } from '../../src/meetings/domain/clips.ts';
import { windowTitle } from '../../src/meetings/domain/title.ts';
import { dropEcho, folderName, markdown, queueMinutes } from '../../src/meetings/domain/transcript.ts';
import { recognise, recogniseUtterance } from '../../src/voices/domain/recognise.ts';
import { VOICE_MODEL } from '../../src/shared/domain/voice.ts';
import type { Meeting, Utterance } from '../../src/meetings/domain/meeting.ts';

const at = { year: 2031, month: 3, day: 10, hour: 9, minute: 0, second: 0 };
const meeting = (ended?: string) => ({ id: 'm', started: '2031-03-10T09:00:00.000Z', ended, app: 'x', area: 'Work', tracks: {}, status: 'done' }) as Meeting;
const utterance = (start: number, end: number, more: Partial<Utterance> = {}) => ({ i: 0, start, end, at: '', speaker: 'Speaker 1', author: 'person', track: 'app', voice: 'app:0', lang: 'en', text: 'x', ...more }) as Utterance;

test('a title of 90 letters is taken and one of 91 is not', () => {
  const programs = [{ name: 'x', titlePatterns: ['^(.+)$'], ignoreTitles: [] }];
  assert.equal(windowTitle(programs, 'x', ['a'.repeat(90)], []), 'a'.repeat(90));
  assert.equal(windowTitle(programs, 'x', ['a'.repeat(91)], []), '');
});

test('a folder name ends at 120 letters', () => {
  assert.equal(folderName(at, 'a'.repeat(101)).length, 120);
  assert.equal(folderName(at, 'a'.repeat(102)).length, 120);
  assert.equal(folderName(at, 'a'.repeat(100)).length, 119);
});

test('the queue is asked for 10 minutes and three times the length, at most 3 hours, 30 without a length', () => {
  const ended = (minutes: number) => new Date(Date.parse('2031-03-10T09:00:00.000Z') + minutes * 60_000).toISOString();
  assert.equal(queueMinutes(meeting(ended(56))), 178);
  assert.equal(queueMinutes(meeting(ended(57))), 180);
  assert.equal(queueMinutes(meeting()), 30);
});

test('an utterance can be asked about from 1.5 to 20 seconds', () => {
  const asked = (end: number) => candidatesOf({ folder: 'f', meeting: meeting(), utterances: [utterance(0, end)], pieces: {}, kept: ['m/0.00-' + end.toFixed(2) + '.wav'], current: true }).length;
  assert.deepEqual([asked(1.49), asked(1.5), asked(20), asked(20.01)], [0, 1, 1, 0]);
});

test('five samples of a voice are kept, and those of 3 to 12 seconds first', () => {
  const one = (start: number, length: number) => ({ meeting: 'm', voice: 'v', start, end: start + length, current: true, unclear: false, pieces: [{}] }) as unknown as Candidate;
  assert.equal(toKeep([0, 1, 2, 3, 4, 5].map((at) => one(at * 20, 3)), [], new Set()).length, 5);
  assert.deepEqual(toKeep([one(0, 2.9), one(20, 3), one(40, 12), one(60, 12.1)], [], new Set()).map(({ start }) => start), [20, 40]);
});

test('the others\' words in the microphone are left out from half of the time and half of the words', () => {
  const theirs = [{ start: 0, end: 2, speaker: 0, lang: 'en', text: 'one two three' }];
  const mine = (start: number, text: string) => dropEcho([{ start, end: start + 4, speaker: 0, lang: 'en', text }], theirs).length;
  assert.equal(mine(0, 'one two three'), 0);
  assert.equal(mine(0.1, 'one two three'), 1);
  assert.equal(mine(0, 'one two four'), 0);
  assert.equal(mine(0, 'one four five'), 1);
});

test('one speaker\'s sentences are joined while less than 3 seconds lie between them', () => {
  const text = (gap: number) => markdown(meeting(), at, [utterance(0, 1, { text: 'One.' }), utterance(1 + gap, 9, { text: 'Two.' })], 'Alice');
  assert.match(text(2.9), /One\. Two\./);
  assert.ok(!text(3).includes('One. Two.'));
});

// Prints in a plane: the likeness of two is the first number of the other.
const print = (likeness: number) => [likeness, Math.sqrt(1 - likeness * likeness)];
const heard = { model: VOICE_MODEL, seconds: 60, embedding: [1, 0] };
const people = (bob: number, carol?: number) => ({ Bob: { model: VOICE_MODEL, embedding: print(bob) }, ...(carol === undefined ? {} : { Carol: { model: VOICE_MODEL, embedding: print(carol) } }) });
const known = { you: 'Alice', ownerPossible: true };

test('a voice is someone from a likeness of 0.7 with a lead of 0.1, and the person from 0.65', () => {
  assert.equal(recognise(heard, people(0.701), known), 'Bob');
  assert.equal(recognise(heard, people(0.699), known), null);
  assert.equal(recognise(heard, people(0.9, 0.79), known), 'Bob');
  assert.equal(recognise(heard, people(0.9, 0.81), known), null);
  const own = (likeness: number) => recognise(heard, { Alice: { model: VOICE_MODEL, embedding: print(likeness) } }, known);
  assert.deepEqual([own(0.651), own(0.649)], ['Alice', null]);
});

test('one utterance is someone by its own print from 0.5 with a lead of 0.15', () => {
  assert.equal(recogniseUtterance([1, 0], people(0.501), known), 'Bob');
  assert.equal(recogniseUtterance([1, 0], people(0.499), known), null);
  assert.equal(recogniseUtterance([1, 0], people(0.9, 0.74), known), 'Bob');
  assert.equal(recogniseUtterance([1, 0], people(0.9, 0.76), known), null);
});

test('the app\'s status counts for 6 seconds, and a fresh failure for 6 minutes', () => {
  const now = '2031-03-10T09:10:00.000Z';
  const before = (seconds: number) => new Date(Date.parse(now) - seconds * 1000).toISOString();
  const status = (updated: string) => ({ app: 'running' as const, pid: 1, status: { updated, pid: 1, recording: null, transcribing: null, queued: [] } });
  assert.equal(whyBusy(status(before(6)), now, []), null);
  assert.ok(whyBusy(status(before(7)), now, []));
  const failed = (seconds: number, attempts: number) => whyBusy(status(now), now, [{ status: 'failed', attempts, changed: before(seconds) }]);
  assert.ok(failed(360, 1));
  assert.equal(failed(361, 1), null);
  assert.equal(failed(1, 2), null);
});

test('the window says the app does not run once it has been silent for five minutes', () => {
  const running = (seconds: number) => statusState({ status: { updated: '2031-03-10T09:00:00.000Z' }, now: new Date(Date.parse('2031-03-10T09:00:00.000Z') + seconds * 1000).toISOString() }).running;
  assert.deepEqual([running(299), running(300)], [true, false]);
});
