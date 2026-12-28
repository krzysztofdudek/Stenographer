// The words of a made-up day: every move with an example, and what an answer says changed.
import type { Day } from './day.ts';

export const MOVES: [word: string, example: string, what: string][] = [
  ['call', 'call begins', 'a talk in Teams begins or ends (call ends)'],
  ['title', 'title "Meeting compact view | Sync"', 'the title the window of the talk shows'],
  ['say', 'say Bob "Can we talk about the date?"', 'somebody speaks for 3 seconds; --lang pl, --unsure. Your own name is your microphone'],
  ['pass', 'pass 30s', 'time passes: s, m, h or d. A talk is over after 20 quiet seconds and is then written down'],
  ['choose', 'choose "Record now" Work', 'an item of the menu, and of its submenu; "Finish setting up…" "Not now" turns its sheet down'],
  ['press', 'press "Meetings"', 'a control of the window, by its text or the beginning of it'],
  ['type', 'type "Carol"', 'text into the field that has the focus, then Return'],
  ['key', 'key "1"', 'a key in the window, such as 1, /, Tab or ArrowLeft'],
  ['edit', 'edit glossary "Stenographer"', 'somebody saves a file in an editor: settings or glossary, the whole text'],
  ['folder', 'folder "~/notes/private"', 'somebody makes a folder'],
  ['device', 'device changes', 'another microphone'],
  ['disk', 'disk full', 'the disk fills (disk full) or has room again (disk free)'],
  ['speech', 'speech missing', 'the speech models work, fail or are missing'],
  ['refuse', 'refuse microphone', 'macOS refuses microphone or accessibility'],
  ['allow', 'allow microphone', 'macOS allows it again'],
  ['app', 'app dies', 'the app dies, or starts again (app starts)'],
  ['hold', 'hold speech', 'the next such operation stands still: speech or write'],
  ['release', 'release speech', 'it goes on'],
  ['run', 'run list', 'words of the command, such as run person rename "Bob" "Robert"; a meeting\'s folder is data/meetings/<as look files shows it>'],
  ['end', 'end', 'ends the day and removes its folder'],
];

export const LOOKS = ['menu', 'window', 'notices', 'files'];

export const HELP = `A made-up day of Stenographer: the real program, invented people, a clock that moves only when you say.

  node sim/main.ts demo <world> [--port <port>] [--show]   starts a day and stays; worlds: empty, new (not set up), week
                                                            a day nobody moves in ends after an hour, or after --idle 10m
  node sim/main.ts do <port> <move>                         one move, answered with what changed
  node sim/main.ts look <port> ${LOOKS.join('|')}            what is there now; the menu needs a Mac
  node sim/main.ts help

Moves:
${MOVES.map(([, example, what]) => `  do <port> ${example.padEnd(44)} ${what}`).join('\n')}`;

export const wrongWord = (word: string) => `no such move: ${word}. The moves: ${MOVES.map(([name]) => name).join(', ')}. Run help for an example of each.`;

/** What is told apart before and after a move. */
export async function seen(day: Day) {
  const { recorder, clock } = day;
  const at = clock.local(clock.now());
  const two = (number: number) => String(number).padStart(2, '0');
  const time = (moment: number) => {
    const local = clock.local(new Date(moment).toISOString());
    return `${two(local.hour)}:${two(local.minute)}`;
  };
  // The reason comes from what the window shows; on a full disk only the menu still knows the error.
  const status = await day.app.screens.status() as { microphone?: string; paused?: boolean; pausedUntil?: string };
  const paused = !status.paused ? null : status.pausedUntil && status.pausedUntil !== 'forever' ? `paused until ${time(Date.parse(status.pausedUntil))}` : 'paused until you resume';
  const why = status.microphone === 'not allowed' ? 'the microphone is not allowed' : paused;
  const state = !recorder.alive ? 'The app does not run'
    : recorder.recording ? `Recording${recorder.recording.manual ? ' by hand' : ''} since ${time(recorder.recording.started)}`
      : !recorder.setupDone ? 'Not set up yet: nothing is recorded' : why ? `Not recording: ${why}` : 'Not recording';
  const shown = recorder.menu && recorder.alive ? (await recorder.menu()).split('\n')[0]! : '';
  const error = shown.startsWith('Error: ') ? shown.slice('Error: '.length) : recorder.error;
  return {
    time: `${two(at.hour)}:${two(at.minute)}:${two(at.second)}`,
    state: error ? `${state}. Error: ${error}` : state,
    files: String(await day.move('look', 'files')).split('\n').filter(Boolean),
    notices: [...day.notice.shown],
    opened: day.opened.map((path) => path.replace(day.root, '~')),
  };
}

type Seen = Awaited<ReturnType<typeof seen>>;

export const changes = (before: string[], after: string[]) => [
  ...before.filter((line) => !after.includes(line)).map((line) => `- ${line}`),
  ...after.filter((line) => !before.includes(line)).map((line) => `+ ${line}`),
];

export function told(before: Seen, after: Seen) {
  const changed = [
    ...changes(before.files, after.files),
    ...after.notices.slice(before.notices.length).map((text) => `notice: ${text}`),
    ...after.opened.slice(before.opened.length).map((path) => `opened: ${path}`),
  ];
  return [`${after.state}   (now ${after.time})`, ...changed].join('\n');
}

/** What a move did which neither the files nor the notices show. */
export function did(move: string, [first = '', second = '']: string[], recording: boolean) {
  if (move === 'choose' && first === 'Finish setting up…') return `the sheet "Tell the others that you record" was answered: ${second || 'I understand, continue'}`;
  if (move === 'edit') return `an editor saved the ${first} file`;
  if (move === 'folder') return `there is a folder ${first} now`;
  if (move === 'say') return recording ? `recorded: ${first} "${second}"` : 'said, and nothing records it';
  if (move === 'title') return `the window of the talk is titled "${first}"`;
  if (move === 'call') return first === 'begins' ? 'the talk began' : 'the talk ended; after 20 quiet seconds it counts as over';
  const said: Record<string, string> = {
    device: 'another microphone is in use',
    disk: first === 'full' ? 'the disk is full from now on' : 'the disk has room again',
    speech: `the speech models ${first === 'missing' ? 'are missing' : first === 'fails' ? 'fail' : 'work'}`,
    refuse: `macOS refuses ${first}`,
    allow: `macOS allows ${first}`,
    app: first === 'dies' ? 'the app died' : 'the app started',
    hold: `the next ${first} will stand still`,
    release: `${first} goes on`,
    run: 'done',
  };
  return said[move] ?? null;
}
