import { silent } from '../../../shared/domain/voice.ts';
import { fault } from '../../../shared/domain/fault.ts';
import type { Files } from '../../../shared/ports/files.ts';
import type { Answer, SampleStore } from '../../ports/sample-store.ts';

const CLIP = /^[\w-]+\/[\w-][\w.-]*\.wav$/;

export function fileSampleStore({ files, data }: { files: Files; data: string }): SampleStore {
  const answersFile = `${data}/labels.jsonl`;
  const folder = `${data}/samples`;
  const clipFile = (clip: string) => {
    if (!CLIP.test(clip)) throw fault(`${clip} is no sample`);
    return `${folder}/${clip}`;
  };
  const meetingFolder = (meeting: string) => {
    if (!/^[\w-]+$/.test(meeting)) throw fault(`${meeting} is no id of a meeting`);
    return `${folder}/${meeting}`;
  };
  const text = async () => new TextDecoder().decode((await files.read(answersFile)) ?? new Uint8Array());
  const write = async (content: string) => ((await files.write(answersFile, content)) === 'written' ? 'saved' as const : 'disk-full' as const);
  const lines = (answers: Answer[]) => answers.map((one) => `${JSON.stringify(one)}\n`).join('');
  return {
    async answers() {
      const last = new Map<string, Answer>();
      for (const line of (await text()).split('\n')) {
        try {
          const one = JSON.parse(line) as Answer;
          last.set(one.key, one);
        } catch {
          // An empty or torn line, which the port leaves out.
        }
      }
      return [...last.values()];
    },
    async addAnswer(answer) {
      const before = await text();
      return write(`${before}${before && !before.endsWith('\n') ? '\n' : ''}${lines([answer])}`);
    },
    saveAnswers: (answers) => write(lines(answers)),
    keep: async (clip, wav) => ((await files.write(clipFile(clip), wav)) === 'written' ? 'saved' : 'disk-full'),
    sample: async (clip) => (CLIP.test(clip) ? files.read(`${folder}/${clip}`) : null),
    async samples(meeting) {
      const out = [];
      for (const { name } of await files.list(meetingFolder(meeting))) {
        if (!name.endsWith('.wav') || name.startsWith('.')) continue;
        const held = await files.info(`${folder}/${meeting}/${name}`);
        if (held && !silent(held.bytes)) out.push(`${meeting}/${name}`);
      }
      return out;
    },
    dropSample: (clip) => files.remove(clipFile(clip)),
    dropSamples: (meeting) => files.remove(meetingFolder(meeting)),
    async version() {
      const [answers, samples] = await Promise.all([files.info(answersFile), files.info(folder)]);
      return `${answers?.changed} ${answers?.bytes} ${samples?.changed}`;
    },
  };
}
