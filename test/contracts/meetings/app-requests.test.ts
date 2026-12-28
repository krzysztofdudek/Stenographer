import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { pipeAppRequests } from '../../../src/meetings/adapters/app-requests/pipe.ts';
import type { AppRequests, Ask } from '../../../src/meetings/ports/app-requests.ts';
import { simulatedAppRequests } from '../../../sim/ports/meetings/app-requests.ts';
import { simulatedClock } from '../../../sim/ports/shared/clock.ts';
import examples from '../../messages/asks.json' with { type: 'json' };

type Case = (typeof examples.cases)[number];
/** The app as the example has it: it answers the ask so, or not at all. */
type Make = (one: Case | null) => { port: AppRequests; ends: () => Promise<unknown> };

function contract(side: string, make: Make) {
  for (const one of examples.cases)
    test(`${side} app-requests: ${one.name}`, async () => {
      const { port, ends } = make(one);
      assert.equal(port.own(), true);
      assert.deepEqual(await ends(), one.ends);
    });
  test(`${side} app-requests: a server that is not the app's own asks nothing`, async () => {
    const { port } = make(null);
    assert.equal(port.own(), false);
    assert.equal(await port.ask({ ask: 'stop' }), 'no-app');
  });
}

contract('simulated', (one) => {
  const made = simulatedAppRequests();
  if (one) made.is(() => (!one.answer ? 'silent' : one.answer.ok ? 'done' : { refused: one.answer.refused! }));
  return { port: made, ends: () => made.ask(one!.ask as Ask) };
});

contract('real', (one) => {
  const clock = simulatedClock();
  const input = new PassThrough();
  const said: unknown[] = [];
  const port = pipeAppRequests({
    clock,
    app: one && {
      input,
      say(line) {
        said.push(JSON.parse(line));
        if (one.answer) input.write(`a line for people\n${JSON.stringify({ ...one.answer, n: said.length })}\n`);
      },
    },
  });
  return {
    port,
    async ends() {
      const asked = port.ask(one!.ask as Ask);
      if (!one!.answer) clock.pass(5000);
      const ended = await asked;
      assert.deepEqual(said, [{ ...one!.line, n: 1 }]);
      return ended;
    },
  };
});

test('real app-requests: each ask has its own number, and an answer that comes too late is dropped', async () => {
  const clock = simulatedClock();
  const input = new PassThrough();
  const said: string[] = [];
  const port = pipeAppRequests({ clock, app: { input, say: (line) => said.push(line) } });
  const first = port.ask({ ask: 'stop' });
  clock.pass(4999);
  const second = port.ask({ ask: 'setup' });
  clock.pass(1);
  assert.deepEqual(await first, { refused: 'The app does not answer. Its state shows whether it did it.' });
  input.write('{"n":1,"ok":true}\n{"n":2,"refused":"the sheet is open"}\n');
  assert.deepEqual(await second, { refused: 'the sheet is open' });
  assert.deepEqual(said.map((line) => JSON.parse(line).n), [1, 2]);
});
