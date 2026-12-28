import { fault } from '../../../src/shared/domain/fault.ts';
import type { Files } from '../../../src/shared/ports/files.ts';
import type { Pace } from '../../pace.ts';

/** The real files, on which a write can be held, stopped halfway, or find the disk full. */
export function wrappedFiles(files: Files, pace: Pace) {
  let full = false;
  let stops: string | null = null;
  let writes = 0;
  let killAt = 0;
  let dead = false;
  const alive = () => {
    if (dead) throw fault('the program is dead');
  };
  const port: Files = {
    ...files,
    async move(from, to) {
      alive();
      return files.move(from, to);
    },
    async remove(path) {
      alive();
      return files.remove(path);
    },
    async makeFolder(path) {
      alive();
      return files.makeFolder(path);
    },
    async write(path, content) {
      await pace.take('write');
      alive();
      if (++writes === killAt) {
        dead = true;
        alive();
      }
      if (full) return 'disk-full';
      if (stops !== null && path.endsWith(stops)) {
        stops = null;
        throw fault(`the program stopped while writing ${path}`);
      }
      return files.write(path, content);
    },
  };
  return {
    ...port,
    diskFull(value: boolean) { full = value; },
    /** The next write of a file whose path ends so never happens. */
    stopAt(ending: string) { stops = ending; },
    /** The program dies instead of its `count`th write from now: nothing changes on the disk until `revive`. */
    killAtWrite(count: number) { [writes, killAt] = [0, count]; },
    /** Says whether it died. */
    revive() {
      const died = dead;
      [dead, killAt] = [false, 0];
      return died;
    },
  };
}
