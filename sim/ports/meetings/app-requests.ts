import { NO_ANSWER } from '../../../src/meetings/domain/asks.ts';
import type { AppRequests, Ask } from '../../../src/meetings/ports/app-requests.ts';

type Said = 'done' | { refused: string } | 'silent';
type App = (what: Ask) => Said | Promise<Said>;

export function simulatedAppRequests() {
  let app: App | null = null;
  const asked: Ask[] = [];
  const port: AppRequests = {
    own: () => app !== null,
    async ask(what) {
      if (!app) return 'no-app';
      asked.push(what);
      const answer = await app(what);
      return answer === 'silent' ? { refused: NO_ANSWER } : answer;
    },
  };
  return {
    ...port,
    asked,
    /** This server is the app's own from now on, and so it answers; null takes the app away. */
    is(next: App | null) { app = next; },
  };
}
