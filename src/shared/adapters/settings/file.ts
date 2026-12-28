import { createHash } from 'node:crypto';
import { readSettings, type SettingsRead } from '../../domain/settings.ts';
import type { Files } from '../../ports/files.ts';
import type { Saved, SettingsSource } from '../../ports/settings.ts';

export function fileSettings({ files, folder, data }: { files: Files; folder: string; data: string }): SettingsSource {
  const textOf = async (name: string) => {
    const bytes = await files.read(`${folder}/${name}`);
    return bytes === null ? null : new TextDecoder().decode(bytes);
  };
  /** data/setup-done, or any meeting: whoever has one of them had a config.json. */
  async function usedBefore() {
    if (await files.info(`${data}/setup-done`)) return true;
    for (const area of await files.list(`${data}/meetings`)) {
      for (const meeting of await files.list(`${data}/meetings/${area.name}`)) if (await files.info(`${data}/meetings/${area.name}/${meeting.name}/meeting.json`)) return true;
    }
    return false;
  }
  /** Defaults stand for a settings file only where there never was one. */
  async function read(): Promise<SettingsRead> {
    let text: string | null;
    try {
      text = await textOf('config.json');
    } catch (error) {
      // A file that cannot be read is the person's to mend: it is told as wrong, never taken for missing.
      return { state: 'wrong', key: 'file', why: (error as Error).message };
    }
    if (text === null && await usedBefore()) return { state: 'wrong', key: 'file', why: 'config.json is missing' };
    return readSettings(text);
  }
  const versioned = async (name: string) => {
    const bytes = await files.read(`${folder}/${name}`);
    return bytes === null ? { text: null, version: 'none' } : { text: new TextDecoder().decode(bytes), version: createHash('sha256').update(bytes).digest('hex') };
  };
  const save = async (name: string, text: string, version: string): Promise<Saved> => {
    const lock = await files.lock('person');
    if (lock === 'busy') return 'busy';
    try {
      if ((await versioned(name)).version !== version) return 'changed';
      return (await files.write(await files.behind(`${folder}/${name}`), text)) === 'written' ? 'saved' : 'disk-full';
    } finally {
      await lock.release();
    }
  };
  return {
    configFile: `${folder}/config.json`,
    texts: async () => ({ config: await versioned('config.json'), glossary: await versioned('glossary.txt') }),
    saveConfig: (text, version) => save('config.json', text, version),
    saveGlossary: (text, version) => save('glossary.txt', text, version),
    read,
    glossary: async () => ((await textOf('glossary.txt')) ?? '').split('\n').map((line) => line.replace(/#.*/, '').trim()).filter(Boolean),
  };
}
