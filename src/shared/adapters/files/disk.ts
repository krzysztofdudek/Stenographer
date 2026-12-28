import { mkdir, readdir, readFile, readlink, realpath, rename, rm, rmdir, stat, symlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fault } from '../../domain/fault.ts';
import type { Clock } from '../../ports/clock.ts';
import type { Files, Lock } from '../../ports/files.ts';
import type { Processes } from './processes.ts';

const PERSON_GIVES_UP_MS = 30_000;
const LOOK_AGAIN_MS = 500;
// What is written is the person's alone: no other account of the machine reads it.
const FOLDER = { recursive: true, mode: 0o700 } as const;
const FILE = { mode: 0o600 };

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code;
const isGone = (error: unknown) => codeOf(error) === 'ENOENT' || codeOf(error) === 'ENOTDIR';
const isFull = (error: unknown) => codeOf(error) === 'ENOSPC' || codeOf(error) === 'EDQUOT';

export function diskFiles({ lockFile, clock, processes }: { lockFile: string; clock: Clock; processes: Processes }): Files {
  let written = 0;
  const beside = (path: string) => join(dirname(path), `.${basename(path).slice(0, 100)}.${processes.own}.${written++}.tmp`);

  async function info(path: string) {
    try {
      const found = await stat(path);
      return { kind: found.isDirectory() ? 'folder' as const : 'file' as const, bytes: found.size, changed: found.mtime.toISOString() };
    } catch (error) {
      if (isGone(error)) return null;
      throw error;
    }
  }

  // A link, so that the lock appears in one step with its holder already in it, and nobody reads an empty one.
  async function take(): Promise<boolean> {
    const holder = JSON.stringify({ pid: processes.own, started: await processes.startOf(processes.own) });
    try {
      await symlink(holder, lockFile).catch(async (error) => {
        if (codeOf(error) !== 'ENOENT') throw error;
        await mkdir(dirname(lockFile), FOLDER);
        await symlink(holder, lockFile);
      });
      return true;
    } catch (error) {
      if (codeOf(error) === 'EEXIST') return false;
      throw error;
    }
  }

  async function dropIfVoid() {
    let holder: { pid?: unknown; started?: unknown } = {};
    try {
      holder = JSON.parse(await readlink(lockFile));
    } catch (error) {
      if (isGone(error)) return;
      // Anything else that names nobody is void, which is what the empty holder says.
      if (codeOf(error) !== 'EINVAL' && !(error instanceof SyntaxError)) throw error;
    }
    if (typeof holder.pid !== 'number' || typeof holder.started !== 'string' || (await processes.startOf(holder.pid)) !== holder.started) await rm(lockFile, { force: true });
  }

  const held: Lock = { release: () => rm(lockFile, { force: true }) };

  return {
    info,
    async behind(path) {
      let at = path;
      for (let links = 0; links < 40; links++) {
        try {
          const to = await readlink(at);
          at = resolve(await realpath(dirname(at)), to);
        } catch (error) {
          if (isGone(error) || codeOf(error) === 'EINVAL') return at;
          throw error;
        }
      }
      throw fault(`${path} is a link that leads nowhere`);
    },
    async read(path) {
      try {
        return new Uint8Array(await readFile(path));
      } catch (error) {
        if (isGone(error)) return null;
        throw error;
      }
    },
    async write(path, content) {
      const part = beside(path);
      try {
        await writeFile(part, content, FILE).catch(async (error) => {
          if (codeOf(error) !== 'ENOENT') throw error;
          await mkdir(dirname(path), FOLDER);
          await writeFile(part, content, FILE);
        });
        await rename(part, path);
        return 'written';
      } catch (error) {
        await rm(part, { force: true });
        if (isFull(error)) return 'disk-full';
        throw error;
      }
    },
    async list(folder) {
      try {
        return (await readdir(folder, { withFileTypes: true })).map((one) => ({ name: one.name, kind: one.isDirectory() ? 'folder' as const : 'file' as const }));
      } catch (error) {
        if (isGone(error)) return [];
        throw error;
      }
    },
    async makeFolder(path) {
      try {
        await mkdir(dirname(path), FOLDER);
        await mkdir(path, { mode: FOLDER.mode });
        return 'made';
      } catch (error) {
        if (codeOf(error) === 'EEXIST') return 'taken';
        if (isFull(error)) return 'disk-full';
        throw error;
      }
    },
    async move(from, to) {
      if (!(await info(from))) return 'not-there';
      if (await info(to)) return 'taken';
      await mkdir(dirname(to), FOLDER);
      await rename(from, to);
      return 'moved';
    },
    remove: (path) => rm(path, { recursive: true, force: true }),
    async removeEmptyFolder(path) {
      try {
        await rmdir(path);
        return 'removed';
      } catch (error) {
        if (isGone(error)) return 'not-there';
        if (codeOf(error) === 'ENOTEMPTY' || codeOf(error) === 'EEXIST') return 'not-empty';
        throw error;
      }
    },
    async lock(who) {
      for (let waited = 0; ; waited += LOOK_AGAIN_MS) {
        if (await take()) return held;
        await dropIfVoid();
        if (who === 'person' && waited >= PERSON_GIVES_UP_MS) return 'busy';
        await clock.wait(LOOK_AGAIN_MS);
      }
    },
  };
}
