import { execFile } from 'node:child_process';
import type { Files } from '../../../shared/ports/files.ts';
import type { AppSeen, AppStatus, Status } from '../../ports/app-status.ts';

const NO_SUCH_JOB = 113;

export function launchdAppStatus({ files, statusFile, launchctl, job }: { files: Files; statusFile: string; launchctl: string; job: string }): AppStatus {
  async function status(): Promise<Status | null> {
    const bytes = await files.read(statusFile);
    if (bytes === null) return null;
    try {
      const read = JSON.parse(new TextDecoder().decode(bytes));
      return typeof read?.updated === 'string' && typeof read.pid === 'number' ? read : null;
    } catch {
      // The port says null for a status that cannot be read.
      return null;
    }
  }
  return {
    async look() {
      const seen = await status();
      return new Promise<AppSeen>((resolve) => {
        execFile(launchctl, ['print', job], (error, stdout) => {
          const pid = Number(/^\s*pid = (\d+)/m.exec(stdout)?.[1]);
          if (error && error.code !== NO_SUCH_JOB) resolve({ app: 'unknown', why: `launchd does not answer: ${error.message.split('\n')[0]}` });
          else if (error || !pid) resolve({ app: 'not-running', status: seen });
          else resolve({ app: 'running', pid, status: seen });
        });
      });
    },
  };
}
