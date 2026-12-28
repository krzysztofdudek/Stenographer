import { execFile } from 'node:child_process';
import type { Notice } from '../../ports/notice.ts';

export function scriptNotice({ program }: { program: string }): Notice {
  return {
    show: (text) => new Promise((resolve) => {
      try {
        execFile(program, ['-e', `display notification ${JSON.stringify(text)} with title "Stenographer"`], (error) => resolve(error ? 'not-shown' : 'shown'));
      } catch {
        // Some refusals to start a program are thrown at once. The meeting's text stands without its notification.
        resolve('not-shown');
      }
    }),
  };
}
