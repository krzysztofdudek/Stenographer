import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';
import type { Clock } from '../../../shared/ports/clock.ts';
import { NO_ANSWER } from '../../domain/asks.ts';
import type { AppRequests, Asked } from '../../ports/app-requests.ts';

const ANSWER_WITHIN_MS = 5000;

export type ToApp = { input: Readable; say(line: string): void };

/** `app` is null when nobody holds the other end. test/messages/asks.json has the lines. */
export function pipeAppRequests({ clock, app }: { clock: Clock; app: ToApp | null }): AppRequests {
  const waiting = new Map<number, (answer: Asked) => void>();
  let asked = 0;
  if (app) {
    createInterface({ input: app.input }).on('line', (line) => {
      let answer: { n?: unknown; ok?: unknown; refused?: unknown };
      try {
        answer = JSON.parse(line) ?? {};
      } catch {
        // Not an answer: there is nobody to tell, and the ask it may have meant ends by the clock.
        return;
      }
      if (typeof answer.n !== 'number') return;
      if (answer.ok === true) waiting.get(answer.n)?.('done');
      else if (typeof answer.refused === 'string') waiting.get(answer.n)?.({ refused: answer.refused });
    });
  }
  return {
    own: () => app !== null,
    ask(what) {
      if (!app) return Promise.resolve('no-app');
      const n = ++asked;
      const { promise, resolve } = Promise.withResolvers<Asked>();
      const end = (answer: Asked) => {
        waiting.delete(n);
        resolve(answer);
      };
      waiting.set(n, end);
      app.say(JSON.stringify({ n, ...what }));
      void clock.wait(ANSWER_WITHIN_MS).then(() => end({ refused: NO_ANSWER }));
      return promise;
    },
  };
}
