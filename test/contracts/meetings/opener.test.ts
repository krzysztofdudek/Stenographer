import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import { macOpener } from '../../../src/meetings/adapters/opener/open.ts';
import type { Opener } from '../../../src/meetings/ports/opener.ts';
import { diskFiles } from '../../../src/shared/adapters/files/disk.ts';
import { simulatedOpener } from '../../../sim/ports/meetings/opener.ts';
import { simulatedClock } from '../../../sim/ports/shared/clock.ts';
import { scratch, standIn } from '../../driver/stand-in.ts';

const filesIn = (folder: string) => diskFiles({ lockFile: `${folder}/lock`, clock: simulatedClock(), processes: { own: 1, startOf: async () => 'now' } });

function contract(side: string, make: (folder: string) => Opener) {
  test(`${side} opener: a file and a folder that are there, and one that is not`, async (t: TestContext) => {
    const folder = scratch((cleanup) => t.after(cleanup));
    writeFileSync(`${folder}/Transcript.md`, '# Sprint review\n');
    const opener = make(folder);
    assert.equal(await opener.open(`${folder}/Transcript.md`), 'opened');
    assert.equal(await opener.reveal(folder), 'opened');
    assert.equal(await opener.open(`${folder}/none`), 'not-there');
    assert.equal(await opener.reveal(`${folder}/none`), 'not-there');
  });
}

contract('simulated', (folder) => simulatedOpener(filesIn(folder)));
const real = (folder: string) => macOpener({ files: filesIn(folder), program: standIn(folder, 'open', `echo "$*" >> '${folder}/said'`) });
contract('real', real);

test('real opener: a file is opened and a folder is shown in the Finder', async (t) => {
  const folder = scratch((cleanup) => t.after(cleanup));
  writeFileSync(`${folder}/Transcript.md`, '# Sprint review\n');
  const opener = real(folder);
  await opener.open(`${folder}/Transcript.md`);
  await opener.reveal(folder);
  assert.equal(readFileSync(`${folder}/said`, 'utf8'), `${folder}/Transcript.md\n-R ${folder}\n`);
});
