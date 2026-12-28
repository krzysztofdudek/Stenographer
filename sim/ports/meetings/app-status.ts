import type { AppSeen, AppStatus } from '../../../src/meetings/ports/app-status.ts';

export function simulatedAppStatus() {
  let seen: AppSeen = { app: 'not-running', status: null };
  const port: AppStatus = { look: async () => structuredClone(seen) };
  return { ...port, is(next: AppSeen) { seen = next; } };
}
