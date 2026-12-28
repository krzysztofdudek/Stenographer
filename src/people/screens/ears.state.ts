type Effect = { meetings: number; given: number; named: number; renamed: number; lost: number };
type Last = { at: string; asks: 'who' | 'check' | 'too'; guess: string; label: string; about: 'voice' | 'line'; effect: Effect | null; area: string | null; teaches: boolean };
type Note = { kind: 'full' } | { kind: 'undone'; effect: Effect | null; gone: boolean };
type Line = { speaker: string; text: string; unclear?: boolean };
type Sample = { key: string; start: number; end: number; text: string };
type Question = {
  key: string; asks: 'who' | 'check' | 'too'; guess: string; other: string | null; reach: number; meetings: number; most: boolean;
  summary: { meeting: { title?: string | null; started: string } }; samples: Sample[];
  suggest: { name: string; score: number }[]; here: string[]; before: Line[]; after: Line[];
};
export type Seen = {
  looking: { read: number; all: number } | null; lines: { named: number; all: number }; checks: { right: number; told: number };
  waiting: number; left: { why: string; voices: number; lines: number }[]; last: Last | null; note: Note | null; writing: boolean;
  question: Question | null; people: string[];
};

const LIKELY = 0.65;

const many = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const where = (lines: number, meetings: number) => `${many(lines, 'line')} in ${many(meetings, 'meeting')}`;

function answered({ asks, guess, label, about, effect, area, teaches }: Last, writing: boolean): string {
  const counted = (head: string, lines: (effect: Effect) => number, meetings: (effect: Effect) => number, tail = '') => {
    if (effect) return `${head}: ${where(lines(effect), meetings(effect))}${tail}.`;
    return writing ? `${head}. The meetings follow…` : `${head}.`;
  };
  if (label.startsWith('?')) {
    if (asks === 'who') {
      return { '?guest': 'A guest.', '?several': 'Several people: each line is named by its own sound.', '?noise': 'Not speech. Not asked again.' }[label]
        ?? 'Not sure. Asked again only if the voice comes back twice.';
    }
    if (label !== '?guest' && label !== '?unknown') return 'Not counted: it could not be told.';
    return about === 'voice' ? counted(`Not ${guess}`, (one) => one.lost, (one) => one.meetings, ' have no name now') : 'Counted as wrong. Say who it is to change the line.';
  }
  if (asks === 'check' && label === guess) return 'Right. It counts in the second number.';
  if (asks === 'too' && label === guess) return `It stays ${guess}.`;
  if (about === 'line') return `Only this line is ${label}; the rest stays ${guess}.`;
  if (!teaches) return `${area} teaches no voices, so only this meeting changed.`;
  const head = asks === 'who' ? `This voice is ${label} now` : `This voice was ${guess} and is ${label} now`;
  const sentence = counted(head, (one) => one.named + one.renamed, (one) => one.given);
  return effect?.lost ? `${sentence} ${many(effect.lost, 'line')} lost their name.` : sentence;
}

function undone({ effect, gone }: Note & { kind: 'undone' }) {
  const back = !effect || !effect.meetings ? 'Taken back.'
    : effect.lost ? `Taken back: ${where(effect.lost, effect.meetings)} have no name again.`
      : `Taken back: ${where(effect.named + effect.renamed, effect.meetings)} have their name of before.`;
  return gone ? `${back} That meeting is deleted.` : back;
}

function saidOf({ last, note, writing }: Seen) {
  if (note?.kind === 'full') return { text: 'Saved. The meetings follow when the disk has room.', ...(last ? { at: last.at } : {}) };
  if (last) return { text: answered(last, writing), at: last.at };
  return note?.kind === 'undone' ? { text: undone(note) } : null;
}

function why({ asks, guess, other, reach, meetings, most }: Question) {
  if (asks === 'check') return 'A random check, so that the second number stays honest.';
  if (asks === 'too') return `You said that another voice was not ${guess} but ${other}, and this one sounds like it.`;
  return `This voice has no name${meetings > 1 ? ` in ${many(meetings, 'meeting')}` : ''}. Up to ${many(reach, 'line')} wait${reach === 1 ? 's' : ''} for it${most ? ', the most of all' : ''}.`;
}

function questionState(one: Question) {
  const brief = (line: Line) => ({ speaker: line.speaker, text: line.text, unclear: !!line.unclear });
  const closest = one.suggest[0];
  return {
    key: one.key, asks: one.asks, why: why(one), guess: one.guess, other: one.other,
    fit: one.asks === 'who' && closest ? (closest.score >= LIKELY ? 'likely' : 'possible') : null,
    title: one.summary.meeting.title || 'Meeting', started: one.summary.meeting.started,
    samples: one.samples.map((sample) => ({ key: sample.key, seconds: Number((sample.end - sample.start).toFixed(1)), text: sample.text })),
    before: one.before.map(brief), after: one.after.map(brief), suggest: one.suggest, here: one.here,
  };
}

export function earsState(seen: Seen) {
  const { looking, lines, checks, waiting, left, writing, question, people } = seen;
  return { looking, lines, checks, waiting, left, said: saidOf(seen), writing, question: question && questionState(question), people };
}
