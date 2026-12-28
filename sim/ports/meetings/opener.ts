import type { Files } from '../../../src/shared/ports/files.ts';
import type { Opener } from '../../../src/meetings/ports/opener.ts';

export function simulatedOpener(files: Files) {
  const opened: string[] = [];
  const show = async (path: string) => {
    if (!(await files.info(path))) return 'not-there' as const;
    opened.push(path);
    return 'opened' as const;
  };
  const port: Opener = { open: show, reveal: show };
  return { ...port, opened };
}
