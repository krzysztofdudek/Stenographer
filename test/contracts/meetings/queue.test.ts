import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { leaseQueue } from '../../../src/meetings/adapters/queue/lease.ts';
import type { Queue } from '../../../src/meetings/ports/queue.ts';
import { simulatedQueue } from '../../../sim/ports/meetings/queue.ts';
import { linesOf, scratch, standIn } from '../../driver/stand-in.ts';

function contract(side: string, make: (t: TestContext) => { queue: Queue; asked: () => Promise<string[]> }) {
  test(`${side} queue: asked to rest and told when it may go on`, async (t) => {
    const { queue, asked } = make(t);
    queue.out('transcription-1', 23);
    queue.in('transcription-1');
    const said = await asked();
    assert.ok(said.some((line) => line.startsWith('out') && line.includes('transcription-1') && line.includes('23m')));
    assert.ok(said.some((line) => line.startsWith('in') && line.includes('transcription-1')));
  });
}

contract('simulated', () => {
  const queue = simulatedQueue();
  return { queue, asked: async () => queue.asked };
});
contract('real', (t) => {
  const folder = scratch((cleanup) => t.after(cleanup));
  const program = standIn(folder, 'lease', `echo "$*" >> '${folder}/said'`);
  return { queue: leaseQueue({ program, path: '/usr/bin:/bin' }), asked: () => linesOf(`${folder}/said`, 2) };
});

test('real queue: a computer without a queue asks nobody', () => {
  const queue = leaseQueue({ program: null, path: '' });
  queue.out('transcription-1', 23);
  queue.in('transcription-1');
});
