export type Put = { copy: string; stands?: string } | { changed: string } | { failed: string };
/** `left`: its area's folder is not there, so it still stands and `takeLeft` will take it. */
export type Taken = 'taken' | 'not-there' | 'left' | 'changed' | { failed: string };

export type Copies = {
  /**
   * Puts the meeting's two text files into `<areaFolder>/<name>/` and gives that folder back. `before` is where they lie
   * now: they are overwritten there when it still fits, else taken from there. Another meeting's folder gets " (2)".
   * A copy changed since it was written is the person's: it is not written over, and is given as `changed`; one that could
   * not be taken from `before` is told in `stands`, every time, until it is gone. An area's folder that has held copies
   * and is not there is not made again.
   */
  put(meeting: string, areaFolder: string, name: string, before: string | null): Promise<Put>;
  /** Takes our two files, and the folder only when it is then empty; neither when the person changed one of them. */
  take(copy: string): Promise<Taken>;
  /** Takes what `take` had to leave, where its folder is back, and gives the copies that still stand. */
  takeLeft(): Promise<string[]>;
  /** Whether an area's folder exists, as it is written in the settings, `~` and all. */
  there(areaFolder: string): Promise<boolean>;
};
