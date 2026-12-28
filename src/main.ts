#!/usr/bin/env node
import { accessSync, constants, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeApp } from './app.ts';
import { words } from './doors/words.ts';
import { pipeAppRequests } from './meetings/adapters/app-requests/pipe.ts';
import { launchdAppStatus } from './meetings/adapters/app-status/launchd.ts';
import { fileCopies } from './meetings/adapters/copies/files.ts';
import { fileMeetingStore } from './meetings/adapters/meeting-store/files.ts';
import { scriptNotice } from './meetings/adapters/notice/osascript.ts';
import { macOpener } from './meetings/adapters/opener/open.ts';
import { leaseQueue } from './meetings/adapters/queue/lease.ts';
import { ffmpegSound } from './meetings/adapters/sound/ffmpeg.ts';
import { pythonSpeech, speechCommand } from './meetings/adapters/speech/python.ts';
import { systemClock } from './shared/adapters/clock/system.ts';
import { diskFiles } from './shared/adapters/files/disk.ts';
import { systemProcesses } from './shared/adapters/files/processes.ts';
import { systemIds } from './shared/adapters/ids/system.ts';
import { fileSettings } from './shared/adapters/settings/file.ts';
import { fileSampleStore } from './voices/adapters/sample-store/files.ts';
import { fileVoiceStore } from './voices/adapters/voice-store/files.ts';

const home = resolve(process.env.STENOGRAPHER_HOME || join(homedir(), '.oma', 'stenographer'));
const data = join(home, 'data');

// The app and launchd start the command with a bare PATH: the places uv, ffmpeg and lease are installed in are added.
const path = [process.env.PATH, join(homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(delimiter);

function onPath(name: string) {
  for (const folder of path.split(delimiter)) {
    const file = join(folder, name);
    try {
      accessSync(file, constants.X_OK);
      return file;
    } catch {
      // Not there, or not a program: the next folder.
    }
  }
  return null;
}

const argv = process.argv.slice(2);
const clock = systemClock();
const files = diskFiles({ lockFile: join(data, 'lock'), clock, processes: systemProcesses() });
const work = join(data, 'work');
const sound = ffmpegSound({ path, work });
const app = makeApp({
  clock,
  files,
  ids: systemIds(),
  settings: fileSettings({ files, folder: join(home, 'config'), data }),
  voiceStore: fileVoiceStore({ files, data }),
  sampleStore: fileSampleStore({ files, data }),
  store: fileMeetingStore({ files, root: join(data, 'meetings') }),
  copies: fileCopies({ files, home: homedir(), data }),
  speech: pythonSpeech({
    files, sound, path,
    models: join(home, 'cache', 'models'),
    hub: process.env.HF_HUB_CACHE || join(process.env.HF_HOME || join(homedir(), '.cache', 'huggingface'), 'hub'),
    samples: join(data, 'samples'),
    work,
    command: speechCommand(fileURLToPath(new URL('../speech', import.meta.url)), join(home, 'cache', 'python')),
  }),
  sound,
  notice: scriptNotice({ program: '/usr/bin/osascript' }),
  opener: macOpener({ files, program: '/usr/bin/open' }),
  queue: leaseQueue({ program: onPath('lease'), path }),
  appRequests: pipeAppRequests({ clock, app: argv[0] === 'ui' && argv.includes('--owned') ? { input: process.stdin, say: (line) => console.log(line) } : null }),
  appStatus: launchdAppStatus({ files, statusFile: join(data, 'status.json'), launchctl: '/bin/launchctl', job: `gui/${process.getuid?.()}/oma.stenographer` }),
});

process.once('SIGINT', () => process.exit(130));
process.once('SIGTERM', () => process.exit(143));
// The app holds our input open for as long as it lives.
if (argv.includes('--owned')) process.stdin.on('end', () => process.exit(1)).resume().unref?.();

const code = await words(app, argv, { out: (line) => console.log(line), err: (line) => console.error(line), cwd: process.cwd(), data: join(data, 'meetings'), version: JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version });
if (code !== null) process.exitCode = code;
