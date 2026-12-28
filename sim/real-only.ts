import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileCopies } from '../src/meetings/adapters/copies/files.ts';
import { fileMeetingStore } from '../src/meetings/adapters/meeting-store/files.ts';
import { diskFiles } from '../src/shared/adapters/files/disk.ts';
import { fileSettings } from '../src/shared/adapters/settings/file.ts';
import type { Clock } from '../src/shared/ports/clock.ts';
import type { Files } from '../src/shared/ports/files.ts';
import { fileSampleStore } from '../src/voices/adapters/sample-store/files.ts';
import { fileVoiceStore } from '../src/voices/adapters/voice-store/files.ts';

export const ALWAYS_REAL = {
  'shared/files': 'a cut-off write proves nothing on a made-up disk',
  'shared/settings': 'the app and the command read one config.json',
  'voices/voice-store': 'what a crash leaves shows only in files',
  'voices/sample-store': 'what a crash leaves shows only in files',
  'meetings/meeting-store': 'the app writes what the command reads',
  'meetings/copies': 'what it may delete depends on the rest of the folder, here inside the world',
};

/** A world's own folder with what is always real in it. `wrap` lets the world stand between the files and their users. */
export function realOnly<F extends Files>(clock: Clock, wrap: (files: Files) => F) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'stenographer-world-')));
  const data = `${root}/data`;
  // One process is the whole world, so the holder of the lock is always alive.
  const files = wrap(diskFiles({ lockFile: `${data}/lock`, clock, processes: { own: 1, startOf: async () => 'this world' } }));
  return {
    root,
    data,
    files,
    settings: fileSettings({ files, folder: `${root}/config`, data }),
    voiceStore: fileVoiceStore({ files, data }),
    sampleStore: fileSampleStore({ files, data }),
    store: fileMeetingStore({ files, root: `${data}/meetings` }),
    copies: fileCopies({ files, home: root, data }),
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
}
