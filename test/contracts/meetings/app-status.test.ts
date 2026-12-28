import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import { launchdAppStatus } from '../../../src/meetings/adapters/app-status/launchd.ts';
import type { AppSeen, AppStatus, Status } from '../../../src/meetings/ports/app-status.ts';
import { diskFiles } from '../../../src/shared/adapters/files/disk.ts';
import { simulatedAppStatus } from '../../../sim/ports/meetings/app-status.ts';
import { simulatedClock } from '../../../sim/ports/shared/clock.ts';
import { scratch, standIn } from '../../driver/stand-in.ts';
import examples from '../../messages/status.json' with { type: 'json' };

const idle = examples.cases[0]!.status as Status;
type Make = (t: TestContext, seen: AppSeen) => AppStatus;

function contract(side: string, make: Make) {
  const cases: AppSeen[] = [
    { app: 'running', pid: 4321, status: idle },
    { app: 'not-running', status: null },
  ];
  for (const seen of cases)
    test(`${side} app-status: ${seen.app}`, async (t) => {
      assert.deepEqual(await make(t, seen).look(), seen);
    });
}

contract('simulated', (_, seen) => {
  const made = simulatedAppStatus();
  made.is(seen);
  return made;
});
contract('real', (t, seen) => {
  const folder = scratch((cleanup) => t.after(cleanup));
  const statusFile = `${folder}/status.json`;
  if (seen.app !== 'unknown' && seen.status) writeFileSync(statusFile, JSON.stringify(seen.status));
  const launchctl = standIn(folder, 'launchctl', seen.app === 'running' ? `printf '{\\n\\tpid = ${seen.pid}\\n}\\n'` : 'exit 113');
  const files = diskFiles({ lockFile: `${folder}/lock`, clock: simulatedClock(), processes: { own: 1, startOf: async () => 'now' } });
  return launchdAppStatus({ files, statusFile, launchctl, job: 'gui/1/example' });
});
