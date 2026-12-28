import { execFile } from 'node:child_process';
import type { Files } from '../../../shared/ports/files.ts';
import type { Opener } from '../../ports/opener.ts';

export function macOpener({ files, program }: { files: Files; program: string }): Opener {
  const run = async (path: string, args: string[]) => {
    if (!(await files.info(path))) return 'not-there' as const;
    return new Promise<'opened' | { failed: string }>((resolve) => {
      execFile(program, args, (error) => resolve(error ? { failed: error.message.split('\n')[0]! } : 'opened'));
    });
  };
  return { open: (file) => run(file, [file]), reveal: (folder) => run(folder, ['-R', folder]) };
}
