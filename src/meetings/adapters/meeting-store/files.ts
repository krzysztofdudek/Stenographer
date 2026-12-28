import type { Files } from '../../../shared/ports/files.ts';
import type { Meeting, Utterance } from '../../domain/meeting.ts';
import type { Damaged, MeetingStore } from '../../ports/meeting-store.ts';

const OURS = ['meeting.json', 'Transcript.md', 'Transcript.jsonl'];
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/'));

export function fileMeetingStore({ files, root }: { files: Files; root: string }): MeetingStore {
  const textOf = async (path: string) => {
    const bytes = await files.read(path);
    return bytes === null ? null : new TextDecoder().decode(bytes);
  };
  const folders = async (of: string) => (await files.list(of)).filter(({ kind, name }) => kind === 'folder' && !name.startsWith('.')).map(({ name }) => `${of}/${name}`).sort();
  const json = (meeting: Meeting) => `${JSON.stringify(meeting, null, 2)}\n`;
  const there = async (folder: string) => (await files.info(folder))?.kind === 'folder';
  const lines = (utterances: Utterance[]) => utterances.map((one) => `${JSON.stringify(one)}\n`).join('');

  async function read(folder: string): Promise<Meeting | Damaged | 'gone'> {
    const text = await textOf(`${folder}/meeting.json`);
    if (text === null) return 'gone';
    try {
      const meeting = JSON.parse(text);
      return meeting && typeof meeting === 'object' && typeof meeting.status === 'string' ? meeting : { damaged: 'meeting.json holds no meeting' };
    } catch (error) {
      // Damage is told by name, never read as no meeting.
      return { damaged: `meeting.json cannot be read: ${(error as Error).message}` };
    }
  }

  async function freeName(area: string, name: string, own: string | null) {
    for (let number = 1; ; number++) {
      const folder = `${area}/${number === 1 ? name : `${name} (${number})`}`;
      if (folder === own || !(await files.info(folder))) return folder;
    }
  }

  return {
    async list() {
      const out = [];
      for (const area of await folders(root)) {
        for (const folder of await folders(area)) {
          const meeting = await read(folder);
          if (meeting !== 'gone') out.push({ folder, meeting });
        }
      }
      return out;
    },
    read,
    async save(folder, meeting) {
      if (!(await there(folder))) return 'gone';
      return (await files.write(`${folder}/meeting.json`, json(meeting))) === 'written' ? 'saved' : 'disk-full';
    },
    async create(area, name, meeting) {
      for (;;) {
        const folder = await freeName(`${root}/${area}`, name, null);
        const made = await files.makeFolder(folder);
        if (made === 'taken') continue;
        if (made === 'disk-full') return 'disk-full';
        if ((await files.write(`${folder}/meeting.json`, json(meeting))) === 'written') return { folder };
        await files.remove(folder);
        return 'disk-full';
      }
    },
    async rename(folder, name) {
      const to = await freeName(parentOf(folder), name, folder);
      if (to === folder) return (await there(folder)) ? { folder } : 'gone';
      return (await files.move(folder, to)) === 'moved' ? { folder: to } : 'gone';
    },
    async move(folder, area) {
      const to = `${root}/${area}/${nameOf(folder)}`;
      const moved = await files.move(folder, to);
      return moved === 'moved' ? { folder: to } : moved === 'taken' ? 'taken' : 'gone';
    },
    remove: (folder) => files.remove(folder),
    areas: async () => (await folders(root)).map(nameOf),
    async utterances(folder) {
      const text = (await textOf(`${folder}/Transcript.jsonl`)) ?? '';
      return text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Utterance);
    },
    async version(folder) {
      const found = await Promise.all(['meeting.json', 'Transcript.jsonl'].map((name) => files.info(`${folder}/${name}`)));
      return found.map((one) => `${one?.changed} ${one?.bytes}`).join(' ');
    },
    async saveText(folder, markdown, utterances) {
      if (!(await there(folder))) return 'gone';
      // The names are read from the .jsonl, so it is written last: a stop between leaves a difference to be found.
      for (const [name, content] of [['Transcript.md', markdown], ['Transcript.jsonl', lines(utterances)]] as const) {
        if ((await files.write(`${folder}/${name}`, content)) === 'disk-full') return 'disk-full';
      }
      return 'saved';
    },
    async saveLines(folder, utterances) {
      if (!(await there(folder))) return 'gone';
      return (await files.write(`${folder}/Transcript.jsonl`, lines(utterances))) === 'written' ? 'saved' : 'disk-full';
    },
    recordings: async (folder) => (await files.list(folder)).filter(({ kind, name }) => kind === 'file' && !name.startsWith('.') && !OURS.includes(name)).map(({ name }) => name),
    removeRecording: (folder, file) => files.remove(`${folder}/${nameOf(file)}`),
  };
}
