import assert from 'node:assert/strict';
import test from 'node:test';
import { systemClock } from '../../../src/shared/adapters/clock/system.ts';
import type { Clock } from '../../../src/shared/ports/clock.ts';
import { simulatedClock } from '../../../sim/ports/shared/clock.ts';

function contract(side: string, make: () => Clock) {
  test(`${side} clock: a moment reads in this zone and back`, () => {
    const clock = make();
    assert.match(clock.now(), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    const moment = '2031-03-10T09:00:00.000Z';
    assert.equal(clock.fromLocal(clock.local(moment)), moment);
  });
}

contract('simulated', () => simulatedClock());
contract('real', () => systemClock());
