export type Program = { name: string; titlePatterns: string[]; ignoreTitles: string[] };

export const cleanTitle = (title: string) => title.replace(/:/g, ' ').replace(/["„”*/\\]/g, '').replace(/\.$/, '').trim();

const pattern = (source: string) => new RegExp(source, 'u');

/**
 * Only a window of the meeting itself names it: chats and other windows beside it must not, and a known person's name,
 * which a call of two carries, is no title.
 */
export function windowTitle(programs: Program[], app: string, windows: string[], people: string[]) {
  const own = programs.filter(({ name }) => name === app);
  const known = new Set(people.map((name) => cleanTitle(name).toLowerCase()));
  for (const program of own.length ? own : programs) {
    const titles = program.titlePatterns.map(pattern);
    const ignored = program.ignoreTitles.map(pattern);
    for (const shown of windows) {
      const raw = titles.map((one) => one.exec(shown)?.[1]).find(Boolean);
      const title = raw && !ignored.some((one) => one.test(raw)) ? cleanTitle(raw) : '';
      if (title && title.length <= 90 && !known.has(title.toLowerCase())) return title;
    }
  }
  return '';
}

const same = (title: string, name: string) => cleanTitle(title).toLowerCase() === cleanTitle(name).toLowerCase();

/** Whether a meeting's title is that name and nothing more. */
export const isOnly = (title: string | null | undefined, name: string) => !!title && same(title, name);

/** The windows but those whose title, as a pattern reads it, is only that name. */
export function withoutNamed(programs: Program[], windows: string[], name: string) {
  const patterns = programs.flatMap(({ titlePatterns }) => titlePatterns.map(pattern));
  return windows.filter((shown) => !same(patterns.map((one) => one.exec(shown)?.[1]).find(Boolean) ?? shown, name));
}
