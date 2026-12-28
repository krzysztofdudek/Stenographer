import { createHash } from 'node:crypto';
import type { Files } from '../../../shared/ports/files.ts';
import type { Copies, Taken } from '../../ports/copies.ts';
import { changedCopy, standingCopy } from '../../domain/copies.ts';

const TEXTS = ['Transcript.md', 'Transcript.jsonl'];
const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/'));
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** What was written into each copy, which copies wait for their folder, and which changed one a meeting left behind. */
type Kept = { written: Record<string, Record<string, string[]>>; left: string[]; beside: Record<string, string> };

const hash = (content: Uint8Array) => createHash('sha256').update(content).digest('hex');

export function fileCopies({ files, home, data }: { files: Files; home: string; data: string }): Copies {
  const record = `${data}/copies.json`;
  async function kept(): Promise<Kept> {
    const bytes = await files.read(record);
    return { written: {}, left: [], beside: {}, ...(bytes ? JSON.parse(new TextDecoder().decode(bytes)) : {}) };
  }
  const keep = async (known: Kept) => (await files.write(record, `${JSON.stringify(known)}\n`)) === 'written';
  const isFolder = async (path: string) => (await files.info(path || '/'))?.kind === 'folder';
  /** Whether one of our two files there holds something we did not write; `next` is what is about to be written. */
  async function changed(known: Kept, copy: string, next: (Uint8Array | null)[] = []) {
    const hashes = known.written[copy];
    if (!hashes) return false;
    for (const [at, text] of TEXTS.entries()) {
      const found = await files.read(`${copy}/${text}`);
      if (found && !same(found, next[at] ?? null) && !hashes[text]?.includes(hash(found))) return true;
    }
    return false;
  }
  const same = (a: Uint8Array | null, b: Uint8Array | null) => a !== null && b !== null && a.length === b.length && a.every((byte, at) => byte === b[at]);

  async function take(copy: string): Promise<Taken> {
    try {
      const known = await kept();
      // A folder of the area that is gone, unmounted or moved, takes the copy out of reach, not out of being.
      if (!(await isFolder(parentOf(copy)))) {
        if (known.written[copy] && !known.left.includes(copy)) known.left.push(copy);
        else if (!known.written[copy]) return 'not-there';
        return (await keep(known)) ? 'left' : { failed: 'the disk is full' };
      }
      const there = !!(await files.info(copy));
      const theirs = there && (await changed(known, copy));
      if (there && !theirs) {
        for (const text of TEXTS) await files.remove(`${copy}/${text}`);
        await files.removeEmptyFolder(copy);
      }
      delete known.written[copy];
      delete known.beside[copy];
      known.left = known.left.filter((one) => one !== copy);
      if (!(await keep(known))) return { failed: 'the disk is full' };
      return theirs ? 'changed' : there ? 'taken' : 'not-there';
    } catch (error) {
      // A folder of the person's that cannot be written is told to them, with why.
      return { failed: (error as Error).message };
    }
  }

  const placeOf = (areaFolder: string) => areaFolder.replace(/^~(?=$|\/)/, home).replace(/\/+$/, '');

  return {
    take,
    there: (areaFolder) => isFolder(placeOf(areaFolder)),
    async takeLeft() {
      for (const copy of (await kept()).left) if (await isFolder(parentOf(copy))) await take(copy);
      return (await kept()).left;
    },
    async put(meeting, areaFolder, name, before) {
      const place = placeOf(areaFolder);
      try {
        const texts = await Promise.all(TEXTS.map((text) => files.read(`${meeting}/${text}`)));
        const known = await kept();
        if (!(await isFolder(place)) && [...Object.keys(known.written), ...known.left].some((copy) => parentOf(copy) === place)) {
          return { failed: before === null ? `There is no folder ${place}.` : standingCopy(before) };
        }
        const fits = before !== null && parentOf(before) === place && (nameOf(before) === name || nameOf(before).replace(/ \(\d+\)$/, '') === name);
        let copy = fits ? before : null;
        for (let number = 1; copy === null; number++) {
          const folder = `${place}/${number === 1 ? name : `${name} (${number})`}`;
          const found = await Promise.all(TEXTS.map((text) => files.read(`${folder}/${text}`)));
          // A stop may have left our own texts, or only the first of them: that folder is ours.
          if (found.every((one, at) => one === null || same(one, texts[at]!)) || same(found[1]!, texts[1]!)) copy = folder;
        }
        if (await changed(known, copy, texts)) return { changed: copy };
        const hashes: Record<string, string[]> = {};
        for (const [at, text] of TEXTS.entries()) {
          const [content, found] = [texts[at], await files.read(`${copy}/${text}`)];
          hashes[text] = [...new Set([found, content].flatMap((one) => (one ? [hash(one)] : [])))];
        }
        // Noted before it is written, so that a stop in between leaves nothing that looks changed by somebody else.
        const noted = known.written[copy];
        if (TEXTS.some((text) => hashes[text]!.join() !== noted?.[text]?.join())) {
          known.written[copy] = hashes;
          known.left = known.left.filter((one) => one !== copy);
          if (!(await keep(known))) return { failed: 'the disk is full' };
        }
        for (const [at, text] of TEXTS.entries()) {
          const content = texts[at];
          if (!content || same(content, await files.read(`${copy}/${text}`))) continue;
          if ((await files.write(`${copy}/${text}`, content)) === 'disk-full') return { failed: 'the disk is full' };
        }
        let stands: string | undefined;
        if (before !== null && before !== copy) {
          const taken = await take(before);
          if (typeof taken === 'object') return taken;
          if (taken === 'left') stands = standingCopy(before);
          if (taken === 'changed') {
            const now = await kept();
            now.beside[copy] = before;
            if (!(await keep(now))) return { failed: 'the disk is full' };
          }
        }
        const beside = (await kept()).beside[copy];
        if (beside && (await files.info(beside))) stands = changedCopy(beside);
        return stands ? { copy, stands } : { copy };
      } catch (error) {
        // As above.
        return { failed: (error as Error).message };
      }
    },
  };
}
