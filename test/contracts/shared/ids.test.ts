import assert from 'node:assert/strict';
import test from 'node:test';
import { systemIds } from '../../../src/shared/adapters/ids/system.ts';
import type { Ids } from '../../../src/shared/ports/ids.ts';
import { simulatedIds } from '../../../sim/ports/shared/ids.ts';

function contract(side: string, make: () => Ids) {
  test(`${side} ids: each id is new, and a number stays below the count`, () => {
    const ids = make();
    assert.equal(new Set(Array.from({ length: 20 }, () => ids.next())).size, 20);
    assert.ok(Array.from({ length: 50 }, () => ids.below(3)).every((one) => Number.isInteger(one) && one >= 0 && one < 3));
  });
}

contract('simulated', () => simulatedIds());
contract('real', () => systemIds());
