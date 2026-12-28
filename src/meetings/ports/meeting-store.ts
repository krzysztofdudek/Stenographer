import type { Meeting, Utterance } from '../domain/meeting.ts';

export type Damaged = { damaged: string };
export type Listed = { folder: string; meeting: Meeting | Damaged };

// A folder is the absolute path of one meeting. Only `create` makes one: a save into a folder that has gone writes nothing.
export type MeetingStore = {
  list(): Promise<Listed[]>;
  read(folder: string): Promise<Meeting | Damaged | 'gone'>;
  save(folder: string, meeting: Meeting): Promise<'saved' | 'gone' | 'disk-full'>;
  /** A taken name gets " (2)", " (3)" and so on. */
  create(area: string, name: string, meeting: Meeting): Promise<{ folder: string } | 'disk-full'>;
  /** Gives the folder another name in its area, with " (2)" when taken. */
  rename(folder: string, name: string): Promise<{ folder: string } | 'gone'>;
  move(folder: string, area: string): Promise<{ folder: string } | 'gone' | 'taken'>;
  remove(folder: string): Promise<void>;
  /** The areas that have a folder. */
  areas(): Promise<string[]>;
  /** Nothing when there is no Transcript.jsonl. */
  utterances(folder: string): Promise<Utterance[]>;
  /** Another text whenever meeting.json or Transcript.jsonl has changed. */
  version(folder: string): Promise<string>;
  saveText(folder: string, markdown: string, utterances: Utterance[]): Promise<'saved' | 'gone' | 'disk-full'>;
  /** Transcript.jsonl alone, for a change that the text for reading does not show. */
  saveLines(folder: string, utterances: Utterance[]): Promise<'saved' | 'gone' | 'disk-full'>;
  /** The names of the recording files that are still there. */
  recordings(folder: string): Promise<string[]>;
  removeRecording(folder: string, file: string): Promise<void>;
};
