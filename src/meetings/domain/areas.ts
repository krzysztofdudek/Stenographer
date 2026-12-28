import type { Settings } from '../../shared/domain/settings.ts';

/** Why the window cannot take this area out, else null. */
export function takenBy(name: string, { areas, callPrograms }: Pick<Settings, 'areas' | 'callPrograms'>, held: string[]): string | null {
  if (held.includes(name)) return 'it has meetings';
  const program = callPrograms.find((one) => one.area === name);
  if (program) return `${program.name} records into it`;
  return areas.length === 1 ? 'it is the last area' : null;
}

// Two names that differ only in case are one folder on a Mac.
export const sameFolderAs = (name: string, others: string[]) => others.find((one) => one !== name && one.toLowerCase() === name.toLowerCase());

export const isFullPath = (folder: string) => /^(\/|~(\/|$))/.test(folder);
