import defaults from './defaults.json' with { type: 'json' };
import { isAreaName } from './names.ts';

export type CallProgram = { name: string; bundleIds: string[]; area: string; titlePatterns: string[]; ignoreTitles: string[] };
export type Area = { name: string; folder: string | null; learnVoices: boolean };
export type Settings = { you: string; languages: string[]; port: number; recordCalls: boolean; callPrograms: CallProgram[]; areas: Area[] };

export type SettingsRead = { state: 'right'; settings: Settings } | { state: 'wrong'; key: 'file' | keyof Settings; why: string };

export const DEFAULTS: Settings = defaults;

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isList = <T>(value: unknown, fits: (one: unknown) => one is T): value is T[] => Array.isArray(value) && value.every(fits);

function isPattern(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    new RegExp(value, 'u');
    return true;
  } catch {
    // Whatever is wrong with the pattern, the key is wrong, and that is what the caller says.
    return false;
  }
}

function programOf(value: unknown, firstArea: string): CallProgram | null {
  if (!isObject(value)) return null;
  const { name, bundleIds, area = firstArea, titlePatterns = [], ignoreTitles = [] } = value;
  if (!isText(name) || !isList(bundleIds, isText) || !isText(area) || !isAreaName(area)) return null;
  if (!isList(titlePatterns, isPattern) || !isList(ignoreTitles, isPattern)) return null;
  return { name, bundleIds, area, titlePatterns, ignoreTitles };
}

function areaOf(value: unknown): Area | null {
  if (!isObject(value)) return null;
  const { name, folder = null, learnVoices = true } = value;
  if (!isText(name) || !isAreaName(name) || !(folder === null || isText(folder)) || typeof learnVoices !== 'boolean') return null;
  return { name, folder, learnVoices };
}

const wrong = (key: 'file' | keyof Settings, why: string): SettingsRead => ({ state: 'wrong', key, why });

export function readSettings(text: string | null): SettingsRead {
  if (text === null) return { state: 'right', settings: structuredClone(DEFAULTS) };
  let own: unknown;
  try {
    own = JSON.parse(text);
  } catch (error) {
    // A file that is not JSON is the person's to mend: it is told, not thrown.
    return wrong('file', error instanceof Error ? error.message : String(error));
  }
  if (!isObject(own)) return wrong('file', 'it does not hold an object');
  const all: Loose = { ...structuredClone(DEFAULTS), ...own };
  const { you, languages, port, recordCalls, callPrograms, areas } = all;
  if (!isText(you) || you.trim() === '') return wrong('you', 'it has to be a name');
  if (!isList(languages, isText) || !languages.length) return wrong('languages', 'it has to be a list of languages');
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) return wrong('port', 'it has to be a number from 1 to 65535');
  if (typeof recordCalls !== 'boolean') return wrong('recordCalls', 'it has to be true or false');
  const places = Array.isArray(areas) ? areas.map(areaOf) : [];
  const known = places.filter((one) => one !== null);
  if (!known.length || known.length !== places.length || new Set(known.map(({ name }) => name)).size !== known.length) return wrong('areas', 'each area needs its own name that can be a folder');
  const programs = Array.isArray(callPrograms) ? callPrograms.map((one) => programOf(one, known[0]!.name)) : null;
  if (!programs || programs.includes(null)) return wrong('callPrograms', 'each program needs a name and bundleIds, and patterns that can be read');
  return { state: 'right', settings: { you, languages, port, recordCalls, callPrograms: programs as CallProgram[], areas: known } };
}

export type Change = { languages: string[] } | { folder: { area: string; folder: string | null } } | { add: Area } | { remove: string };

const folderOf = (value: unknown) => (typeof value === 'string' ? value.trim() || null : value === null ? null : undefined);

/** What the window sends, or null when it is none of the four changes. */
export function changeOf(value: unknown): Change | null {
  if (!isObject(value) || Object.keys(value).length !== 1) return null;
  const { languages, folder, add, remove } = value;
  if (isList(languages, isText)) return { languages };
  if (isText(remove)) return { remove };
  if (isObject(folder)) {
    const to = folderOf(folder.folder);
    return isText(folder.area) && to !== undefined ? { folder: { area: folder.area, folder: to } } : null;
  }
  if (!isObject(add)) return null;
  const to = folderOf(add.folder);
  return isText(add.name) && to !== undefined && typeof add.learnVoices === 'boolean' ? { add: { name: add.name.trim(), folder: to, learnVoices: add.learnVoices } } : null;
}

/** Puts the change into the text of config.json: only the named keys are replaced, and a wrong result is not given. */
export function changeSettings(text: string | null, change: Change): { state: 'changed'; text: string } | (SettingsRead & { state: 'wrong' }) {
  const before = readSettings(text);
  if (before.state === 'wrong') return before;
  const own = (text === null ? {} : JSON.parse(text)) as Loose;
  const areas = (own.areas ?? structuredClone(DEFAULTS.areas)) as Loose[];
  if ('languages' in change) own.languages = [...new Set(change.languages)];
  else if ('add' in change) own.areas = [...areas, { ...change.add }];
  else if ('remove' in change) own.areas = areas.filter(({ name }) => name !== change.remove);
  else own.areas = areas.map((one) => (one.name === change.folder.area ? { ...one, folder: change.folder.folder } : one));
  const changed = `${JSON.stringify(own, null, 2)}\n`;
  const after = readSettings(changed);
  return after.state === 'wrong' ? after : { state: 'changed', text: changed };
}
