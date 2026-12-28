import { fault } from '../../../shared/domain/fault.ts';
import type { MeetingPrints } from '../../../shared/domain/voice.ts';
import type { Files } from '../../../shared/ports/files.ts';
import type { Library, VoiceStore } from '../../ports/voice-store.ts';

export function fileVoiceStore({ files, data }: { files: Files; data: string }): VoiceStore {
  const libraryFile = `${data}/voices.json`;
  const printsFolder = `${data}/voices`;
  const printsFile = (meeting: string) => {
    if (!/^[\w-]+$/.test(meeting)) throw fault(`${meeting} is no id of a meeting`);
    return `${printsFolder}/${meeting}.json`;
  };
  async function readJson<T>(path: string, empty: T): Promise<T> {
    const bytes = await files.read(path);
    if (bytes === null) return empty;
    try {
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (error) {
      throw fault(`${path} is damaged: ${(error as Error).message}`);
    }
  }
  const save = async (path: string, value: unknown) => ((await files.write(path, JSON.stringify(value))) === 'written' ? 'saved' as const : 'disk-full' as const);
  return {
    library: () => readJson<Library>(libraryFile, { people: {}, me: [], pending: [] }),
    saveLibrary: (library) => save(libraryFile, library),
    prints: (meeting) => readJson<MeetingPrints>(printsFile(meeting), { voices: {}, turns: {} }),
    savePrints: (meeting, prints) => save(printsFile(meeting), prints),
    dropPrints: (meeting) => files.remove(printsFile(meeting)),
    printed: async () => (await files.list(printsFolder)).filter(({ name }) => /^[\w-]+\.json$/.test(name)).map(({ name }) => name.slice(0, -5)),
    async version() {
      const [library, folder] = await Promise.all([files.info(libraryFile), files.info(printsFolder)]);
      return `${library?.changed} ${library?.bytes} ${folder?.changed}`;
    },
  };
}
