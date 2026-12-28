import type { SettingsRead } from '../domain/settings.ts';

export type Text = { text: string | null; version: string };
export type Saved = 'saved' | 'changed' | 'disk-full' | 'busy';

export type SettingsSource = {
  /**
   * A config.json that was never there reads as the defaults. A wrong one, one that cannot be read, and one missing where
   * data/setup-done or a meeting says there was one, are returned as wrong, never thrown.
   */
  read(): Promise<SettingsRead>;
  /** The names of glossary.txt, without comments and empty lines; none when there is no file. */
  glossary(): Promise<string[]>;
  /** Where config.json lies, there or not. */
  readonly configFile: string;
  /** The two files as they are; `version` is another when the content is. */
  texts(): Promise<{ config: Text; glossary: Text }>;
  /** Writes whole, under data/lock, only when the file is still the `version` read; a link stays one. */
  saveConfig(text: string, version: string): Promise<Saved>;
  saveGlossary(text: string, version: string): Promise<Saved>;
};
