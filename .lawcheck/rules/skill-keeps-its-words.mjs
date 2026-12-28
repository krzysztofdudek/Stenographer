import { basename, dirname } from 'node:path';

const LARGEST = 6000;
const FAULT = `**A fault of Stenographer itself.** When it does something else than its texts say, and doing what \`stenographer check\` advises does not mend it, report it. Ten lines at most: what you did, what happened, what should have happened, the version, the system, and what \`stenographer check\` says. Replace every name, address, path and key by an invented one.
When a conversation called "Stenographer • Lead" is among this person's, send the report there. Otherwise look whether the fault is known (\`gh issue list -R krzysztofdudek/Stenographer --state all --search "<words>"\`, with general words, never a name or a path of the person). When it is not, show the person the exact text, and open the issue only after their yes.`;

export function check({ files: [file] }) {
  const out = [];
  if (Buffer.byteLength(file.text) > LARGEST) out.push({ message: `has more than ${LARGEST} bytes; an agent reads it whole each time` });
  const head = /^---\n([\s\S]*?)\n---\n/.exec(file.text)?.[1] ?? '';
  const value = (key) => new RegExp(`^${key}: +(\\S.*)$`, 'm').exec(head)?.[1];
  if (value('name') !== basename(dirname(file.path))) out.push({ line: 2, message: `its name has to be ${basename(dirname(file.path))}, as the folder` });
  const description = value('description') ?? '';
  if (!description || description.length > 1024 || /: /.test(description)) out.push({ line: 3, message: 'needs a description on one line, at most 1024 characters, without a colon and a space, which break the head for some programs' });
  if (!file.text.includes(FAULT)) out.push({ message: 'does not hold the part "A fault of Stenographer itself" word for word; all the programs of this maker say it alike' });
  return out;
}
