import { refuse, type Refusal } from '../../shared/domain/result.ts';
import { changeOf, changeSettings, readSettings, type Settings } from '../../shared/domain/settings.ts';
import type { Saved } from '../../shared/ports/settings.ts';
import { isFullPath, sameFolderAs, takenBy } from '../domain/areas.ts';
import { diskFull, wrongSettings, type Context } from './context.ts';
import { heldAreas } from './looking.ts';

export type SettingsNow = { version: string; settings: Settings | null; wrong: string | null; held: string[]; glossary: { text: string; version: string } };
export type Elsewhere = { changed: string; now: SettingsNow };

export async function settingsWindow(context: Context): Promise<SettingsNow> {
  const { config, glossary } = await context.settings.texts();
  const read = config.text === null ? await context.settings.read() : readSettings(config.text);
  return {
    version: config.version,
    settings: read.state === 'right' ? read.settings : null,
    wrong: read.state === 'right' ? null : wrongSettings(read),
    held: await heldAreas(context),
    glossary: { text: glossary.text ?? '', version: glossary.version },
  };
}

const elsewhere = async (context: Context, file: string): Promise<Elsewhere> => ({ changed: `${file} was changed elsewhere. This is how it stands now.`, now: await settingsWindow(context) });

async function saved(context: Context, result: Saved, file: string): Promise<SettingsNow | Elsewhere | Refusal> {
  if (result === 'saved') return settingsWindow(context);
  if (result === 'changed') return elsewhere(context, file);
  return result === 'busy' ? refuse('another change is being made; try again') : diskFull();
}

export async function changeSetting(context: Context, version: string, asked: unknown) {
  const change = changeOf(asked);
  if (!change) return refuse('that is no change of a setting');
  const { config } = await context.settings.texts();
  if (config.version !== version) return elsewhere(context, 'config.json');
  const read = config.text === null ? await context.settings.read() : readSettings(config.text);
  if (read.state === 'wrong') return refuse(wrongSettings(read));
  const { areas } = read.settings;
  const names = areas.map(({ name }) => name);
  if ('languages' in change && !change.languages.length) return refuse('the last language cannot be taken out');
  if ('remove' in change) {
    if (!names.includes(change.remove)) return refuse(`there is no area ${change.remove}`);
    const why = takenBy(change.remove, read.settings, await heldAreas(context));
    if (why) return refuse(`${change.remove} cannot be taken out: ${why}`);
  }
  if ('folder' in change && !names.includes(change.folder.area)) return refuse(`there is no area ${change.folder.area}`);
  if ('add' in change) {
    const taken = sameFolderAs(change.add.name, [...names, ...await heldAreas(context)]);
    if (names.includes(change.add.name) || taken) return refuse(`there is an area ${taken ?? change.add.name} already`);
  }
  const folder = 'folder' in change ? change.folder.folder : 'add' in change ? change.add.folder : null;
  if (folder !== null && !(isFullPath(folder) && await context.copies.there(folder))) return refuse(`There is no folder ${folder}.`);
  const made = changeSettings(config.text, change);
  if (made.state === 'wrong') return refuse(made.why);
  return saved(context, await context.settings.saveConfig(made.text, version), 'config.json');
}

export async function saveNames(context: Context, version: string, text: string) {
  return saved(context, await context.settings.saveGlossary(text, version), 'glossary.txt');
}

export async function openSettings({ opener, settings }: Context) {
  const shown = await opener.open(settings.configFile);
  return shown === 'opened' ? null : refuse(shown === 'not-there' ? 'there is no config.json yet' : shown.failed);
}
