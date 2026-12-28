import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function scratch(after: (cleanup: () => void) => void) {
  const folder = mkdtempSync(join(tmpdir(), 'stenographer-contract-'));
  after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

/** A made-up program of the machine. */
export function standIn(folder: string, name: string, shell: string) {
  const file = join(folder, name);
  writeFileSync(file, `#!/bin/sh\n${shell}\n`);
  chmodSync(file, 0o755);
  return file;
}

/** What a program nobody waits for has written, once it holds so many lines. */
export async function linesOf(file: string, count: number) {
  for (;;) {
    const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
    if (lines.length >= count) return lines;
    await new Promise((resolve) => { setTimeout(resolve, 5); });
  }
}
