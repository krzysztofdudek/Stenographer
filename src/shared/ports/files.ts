export type Entry = { name: string; kind: 'file' | 'folder' };
export type Info = { kind: 'file' | 'folder'; bytes: number; changed: string };
export type Written = 'written' | 'disk-full';
export type Lock = { release(): Promise<void> };

// Paths are absolute. Whatever is not named in a result, such as a refused permission, is thrown.
export type Files = {
  read(path: string): Promise<Uint8Array | null>;
  /** The whole file or nothing: a write that stops leaves what was there. Makes the folders above. */
  write(path: string, content: Uint8Array | string): Promise<Written>;
  info(path: string): Promise<Info | null>;
  /** The file a link stands for, also one that is not there yet; any other path as it is. */
  behind(path: string): Promise<string>;
  /** Nothing when there is no such folder. */
  list(folder: string): Promise<Entry[]>;
  makeFolder(path: string): Promise<'made' | 'taken' | 'disk-full'>;
  move(from: string, to: string): Promise<'moved' | 'not-there' | 'taken'>;
  /** A file, or a folder with all it holds; nothing to do when it is not there. */
  remove(path: string): Promise<void>;
  removeEmptyFolder(path: string): Promise<'removed' | 'not-empty' | 'not-there'>;
  /** data/lock. A person's change gives up after 30 seconds; a finished transcription waits until it has it. */
  lock(who: 'person' | 'transcription'): Promise<Lock | 'busy'>;
};
