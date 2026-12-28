import type { Settings } from '../../shared/domain/settings.ts';
import { takenBy } from '../domain/areas.ts';

const LANGUAGES: Record<string, string> = { pl: 'Polish', en: 'English', ru: 'Russian', es: 'Spanish' };

type Given = { version: string; settings: Settings | null; wrong: string | null; held: string[]; glossary: { text: string; version: string } };

/** Wrong settings offer no language and no area: the file is then mended in an editor. */
export function settingsState({ version, settings, wrong, held, glossary }: Given) {
  const codes = settings ? [...new Set([...Object.keys(LANGUAGES), ...settings.languages])] : [];
  return {
    version,
    languages: codes.map((code) => ({ code, name: LANGUAGES[code] ?? code, on: settings!.languages.includes(code) })),
    areas: (settings?.areas ?? []).map(({ name, folder, learnVoices }) => ({ name, folder, learns: learnVoices, takenBy: takenBy(name, settings!, held) })),
    glossary,
    wrong,
  };
}
