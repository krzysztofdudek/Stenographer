// One file for each kind of question, so that the stops at every write run side by side.
import test from 'node:test';
import { KINDS, stoppedAtAnyWrite } from '../../sim/queue.ts';

test('an answer and an undo stopped at any write are each all or nothing, check: no, a name', (t) => stoppedAtAnyWrite(KINDS[6]!, t));
