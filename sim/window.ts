import type { openWorld } from './world.ts';

type World = Awaited<ReturnType<typeof openWorld>>;
type Control = { name: string; press(): unknown };
type Field = (text: string) => unknown;
type View = 'meetings' | 'ears' | 'settings';
type Shown = { lines: string[]; controls: Control[] };
type Ears = Exclude<Awaited<ReturnType<World['app']['screens']['ears']>>, { refused: string }>;
type Question = NonNullable<Ears['question']>;
type Settings = Awaited<ReturnType<World['app']['screens']['settings']>>;

const REASONS: Record<string, string> = { little: 'spoke too little', guest: 'guests', 'not sure': 'not sure', several: 'several people', 'not speech': 'not speech', 'no sample': 'no sample to play' };
const NOT_THE_APPS = 'Record from the menu or the app’s window.';
const count = (number: number, word: string) => `${number} ${word}${number === 1 ? '' : 's'}`;
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0142/g, 'l');

/** The window where there is no page to press: the screen states, and what their controls do. */
export function simulatedWindow({ app, clock }: World) {
  let view: View = 'meetings';
  let meeting: string | null = null;
  let person: string | null = null;
  let field: Field | null = null;
  let asked: Control[] | null = null;
  let picking = false;
  let said = '';
  const deleted = new Set<string>();
  const letters: Record<string, string> = {};
  const ear = { id: '', sample: 0, no: false };
  let settings: Settings | null = null;
  const drafts = { folders: {} as Record<string, string>, name: '', folder: '', learn: true, names: null as string | null };

  const told = (result: unknown) => {
    said = typeof result === 'object' && result !== null && 'refused' in result ? String(result.refused) : '';
  };
  const confirm = (yes: string, act: () => Promise<unknown>) => {
    asked = [{ name: yes, press: async () => { asked = null; told(await act()); } }, { name: 'Keep', press: () => { asked = null; } }];
  };
  const folderOf = async (id: string) => {
    const found = await app.meetings.byId(id);
    return 'refused' in found ? '' : found.folder;
  };
  const hour = (iso: string) => {
    const { hour: h, minute } = clock.local(iso);
    return `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  };

  async function ask(what: string, area: string) {
    picking = false;
    told(await app.meetings.askApp(what, area));
  }

  async function rail({ lines, controls }: Shown) {
    const s = await app.screens.status() as { running: boolean; asks: boolean; setupDone?: boolean; recording?: string | null; byHand?: boolean; since?: string; microphone?: string; transcribing?: string | null; queued?: string[]; paused?: boolean; pausedUntil?: string };
    const button = (name: string, press: () => unknown) => (s.asks ? controls.push({ name, press }) : lines.push(NOT_THE_APPS));
    if (!s.running) lines.push('The app does not run: nothing is recorded. Run stenographer up.');
    else if (s.setupDone === false) {
      lines.push('Not set up yet: nothing is recorded.');
      button('Finish setting up…', () => ask('setup', ''));
    } else if (s.recording && s.byHand) {
      lines.push(`Recording by hand since ${hour(s.since!)}`);
      button('Stop', () => ask('stop', ''));
    } else if (s.recording) lines.push(`Recording since ${hour(s.since!)}, until the call ends.`);
    else if (s.microphone === 'not allowed') lines.push('The microphone is not allowed: System Settings → Privacy & Security');
    else {
      if (s.transcribing) lines.push(`Transcribing${s.queued?.length ? `, ${s.queued.length} more waiting` : ''}`);
      else if (s.paused) lines.push(s.pausedUntil && s.pausedUntil !== 'forever' ? `Paused until ${hour(s.pausedUntil)}` : 'Paused until you resume');
      else lines.push('Waiting for a call');
      if (picking && s.asks) {
        const read = await app.screens.settings();
        for (const { name } of read.areas) controls.push({ name, press: () => ask('record', name) });
      } else button('Record now', () => { picking = true; });
    }
  }

  function assignLetters(names: string[]) {
    for (const name of Object.keys(letters)) if (!names.includes(name)) delete letters[name];
    const used = new Set(Object.values(letters));
    for (const name of names) {
      if (letters[name]) continue;
      const parts = plain(name).split(/\s+/).map((part) => part.replace(/[^a-z]/g, ''));
      const letter = [...parts.map((part) => part[0]), ...parts.join(''), ...'abcdefghijklmnopqrstuvwxyz'].find((one) => one && !used.has(one));
      if (letter) {
        letters[name] = letter;
        used.add(letter);
      }
    }
  }

  async function earsShown() {
    const state = await app.screens.ears();
    if ('refused' in state) return state;
    assignLetters(state.people);
    const id = state.question ? `${state.question.key}|${state.question.asks}` : '';
    if (id !== ear.id) Object.assign(ear, { id, sample: 0, no: false });
    return state;
  }

  async function answer(question: Question, label: string) {
    const { key, asks, guess } = question;
    told(await app.people.ears.answer({ key, asks, guess, label }) ?? null);
    await app.people.ears.settled();
  }

  async function undo(at: string) {
    told(await app.people.ears.undo(at) ?? null);
    await app.people.ears.settled();
  }

  function answersOf(question: Question): [key: string, text: string, label: string | null][][] {
    const one = question.suggest[0]?.name;
    if (ear.no) return [[], [['3', 'Nobody I will meet again', '?guest'], ['0', 'Not sure', '?unknown']]];
    const cannot: [string, string, string][] = [['4', 'Several people', '?several'], ['5', 'Not speech', '?noise'], ['0', 'Not sure', '?dont-know']];
    if (question.asks === 'check') return [[['1', `Yes, ${question.guess}`, question.guess], ['2', 'No, someone else', null]], cannot];
    if (question.asks === 'too') return [[['1', `Yes, ${question.other}`, question.other], ['2', `No, it stays ${question.guess}`, question.guess]], [['0', 'Not sure', question.guess]]];
    return [one ? [['1', `Yes, ${one}${question.fit ? ` · ${question.fit}` : ''}`, one]] : [], [['3', 'Nobody I will meet again', '?guest'], ...cannot]];
  }

  function find(names: string[], typed: string) {
    const wanted = plain(typed.trim());
    const found = names.filter((name) => plain(name).includes(wanted));
    return found.find((name) => plain(name) === wanted) ?? found[0] ?? typed.trim();
  }

  async function ears({ lines, controls }: Shown) {
    const state = await earsShown();
    if ('refused' in state) return void lines.push(state.refused);
    const { lines: named, checks, looking, question, people } = state;
    if (looking) return void lines.push(`Looking through the meetings: ${looking.read} of ${looking.all}.`);
    lines.push(`Lines of others that carry a name: ${named.all ? `${Math.floor((100 * named.named) / named.all)}% (${named.named} of ${named.all})` : 'no lines yet'}`);
    lines.push(`Names given by itself, checked at random: ${checks.told ? `${checks.right} of ${checks.told} right` : 'none checked yet'}`);
    const at = state.said && 'at' in state.said ? state.said.at : undefined;
    if (state.said) lines.push(`✓ ${state.said.text}`);
    if (at) controls.push({ name: '← Undo', press: () => undo(at) });
    if (!question) {
      if (!named.all) return void lines.push('Nothing to ask yet.');
      const nameless = state.left.reduce((sum, one) => sum + one.lines, 0);
      lines.push('Nothing worth asking');
      if (nameless) {
        lines.push(`What is left would hardly move the numbers. ${count(nameless, 'line')} ${nameless === 1 ? 'has' : 'have'} no name:`);
        lines.push(state.left.toSorted((a, b) => b.lines - a.lines).map((one) => `${one.lines} ${one.why === 'guest' && one.lines === 1 ? 'guest' : REASONS[one.why]}`).join(' · '), 'You can name them in their meeting.');
      }
      return;
    }
    lines.push(ear.no ? `Not ${question.guess}. Who is it?` : question.asks === 'check' ? `Is this ${question.guess}?`
      : question.asks === 'too' ? `You named this voice ${question.guess}. Is it ${question.other} too?` : 'Who is this?', question.why);
    const sample = question.samples[ear.sample];
    if (sample) {
      const around = (some: Question['before']) => (ear.sample ? [] : some.map((one) => `${one.speaker}: ${one.text}`));
      lines.push(`${question.title} · ${sample.seconds} s`, ...around(question.before), `▸ ${sample.text}`, ...around(question.after));
      controls.push({ name: 'Space Again', press: () => {} });
      if (question.samples.length > 1) controls.push({ name: 'Tab Another sample', press: () => { ear.sample = (ear.sample + 1) % question.samples.length; } });
    } else lines.push(`There is no sample to play. Look in “${question.title}”.`);
    const [main, rest] = answersOf(question) as [ReturnType<typeof answersOf>[number], ReturnType<typeof answersOf>[number]];
    const given = ([key, text, label]: ReturnType<typeof answersOf>[number][number]) => ({ name: `${key} ${text}`, press: () => (label === null ? void (ear.no = true) : answer(question, label)) });
    controls.push(...main.map(given));
    const taken = new Set([...main.map(([, , label]) => label), ...(ear.no || question.asks === 'check' ? [question.guess] : [])]);
    for (const name of people.filter((one) => !taken.has(one))) controls.push({ name: `${letters[name] ?? '·'} ${name}`, press: () => answer(question, name) });
    controls.push({ name: '/ Find or add a person…', press: () => { field = (typed: string) => (typed.trim() ? answer(question, find(people, typed)) : null); } });
    controls.push(...rest.map(given));
    if (ear.no) controls.push({ name: '← Back', press: () => { ear.no = false; } });
  }

  async function load() {
    settings = await app.screens.settings();
  }

  async function change(result: Promise<unknown>, done: () => void) {
    const answered = await result as { refused?: string; changed?: string; now?: Settings };
    if (answered.refused) return void (said = answered.refused);
    if (answered.changed) {
      [settings, said, drafts.folders, drafts.names] = [answered.now!, answered.changed, {}, null];
      return;
    }
    said = '';
    settings = answered as unknown as Settings;
    done();
  }

  async function settingsShown({ lines, controls }: Shown) {
    if (!settings) await load();
    const read = settings!;
    const set = (what: unknown, done = () => {}) => change(app.changeSetting(read.version, what), done);
    if (read.wrong) lines.push(read.wrong);
    else {
      lines.push('Languages', read.languages.map((one) => `[${one.on ? 'x' : ' '}] ${one.name}`).join(' '));
      for (const one of read.languages) controls.push({ name: one.name, press: () => set({ languages: read.languages.filter((other) => (other === one ? !other.on : other.on)).map(({ code }) => code) }) });
      lines.push('Areas');
      for (const area of read.areas) {
        lines.push(`${area.name}  ${drafts.folders[area.name] ?? area.folder ?? 'no folder'}${area.learns ? '' : '  teaches no voices'}${area.takenBy ? `  Stays: ${area.takenBy}` : ''}`);
        const save = () => {
          const typed = (drafts.folders[area.name] ?? area.folder ?? '').trim();
          return set({ folder: { area: area.name, folder: typed || null } }, () => delete drafts.folders[area.name]);
        };
        controls.push({ name: `Folder of ${area.name}`, press: () => { field = (typed: string) => { drafts.folders[area.name] = typed; return save(); }; } });
        controls.push({ name: `Save ${area.name}`, press: save });
        if (!area.takenBy) controls.push({ name: `Take out ${area.name}`, press: () => set({ remove: area.name }) });
      }
      lines.push(`[${drafts.name || 'name'}] [${drafts.folder || 'folder'}] [${drafts.learn ? 'x' : ' '}] learn voices`);
      controls.push(
        { name: 'New area name', press: () => { field = (typed: string) => { drafts.name = typed; }; } },
        { name: 'New area folder', press: () => { field = (typed: string) => { drafts.folder = typed; }; } },
        { name: 'learn voices', press: () => { drafts.learn = !drafts.learn; } },
        { name: 'Add an area', press: () => {
          if (!drafts.name.trim()) return void (said = 'A new area needs a name.');
          return set({ add: { name: drafts.name.trim(), folder: drafts.folder.trim() || null, learnVoices: drafts.learn } }, () => Object.assign(drafts, { name: '', folder: '', learn: true }));
        } },
      );
    }
    lines.push('Names to be spelled right, one in a line', ...(drafts.names ?? read.glossary.text).split('\n').filter(Boolean));
    controls.push(
      { name: 'Names to be spelled right', press: () => { field = (typed: string) => { drafts.names = typed; }; } },
      { name: 'Save names', press: () => change(app.saveNames(read.glossary.version, drafts.names ?? read.glossary.text), () => { drafts.names = null; }) },
      { name: 'Open config.json', press: async () => told(await app.meetings.openSettings()) },
    );
  }

  async function meetingsShown({ lines, controls }: Shown) {
    const meetings = await app.screens.meetings();
    const areas = await app.screens.areas();
    if ('refused' in areas) return void lines.push(areas.refused);
    for (const row of meetings) controls.push({ name: row.title, press: () => { [meeting, person, field] = [row.id, null, null]; } });
    lines.push(...meetings.map((row) => `${row.title} (${row.status})`));
    const people = await app.screens.people();
    if (!('refused' in people)) for (const { name } of people.people) controls.push({ name, press: () => { [person, meeting, field] = [name, null, null]; } });
    const found = meeting ? await app.screens.meeting(meeting) : null;
    if (meeting && found && !('refused' in found)) {
      const folder = await folderOf(meeting);
      const speakers = Object.keys(found.share);
      lines.push(`# ${found.title}`, ...found.utterances.map((one) => `${one.speaker}: ${one.text}`));
      // A speaker's name comes before the person of the same name.
      controls.unshift(...speakers.map((from) => ({ name: from, press: () => { field = async (to: string) => told(to ? await app.meetings.nameSpeaker(folder, from, to) : await app.meetings.markAbsent(folder, from)); } })));
      const show = (what: string) => app.meetings.show(found.id, what).then(told);
      controls.push({ name: 'Open the transcript', press: () => show('transcript') }, { name: 'Show the folder', press: () => show('folder') });
      if (found.status === 'failed') controls.push({ name: 'Transcribe again', press: async () => told(await app.meetings.handOver(folder)) });
      if (!['recording', 'transcribing'].includes(found.status)) {
        for (const { name } of areas.areas.filter(({ name }) => name !== found.area)) controls.push({ name: `Move to: ${name}…`, press: () => confirm('Move', async () => app.meetings.move(folder, name)) });
      }
      if (found.status !== 'recording') {
        controls.push({ name: 'Delete…', press: () => confirm('Delete', async () => {
          const result = await app.meetings.delete(folder);
          if (typeof result === 'string' && result.startsWith('deleted')) { deleted.add(found.id); meeting = null; }
          return result;
        }) });
      }
    }
    if (person) controls.push({ name: 'Forget this person…', press: () => confirm('Forget', () => app.people.forget(person!)) });
  }

  async function shown(): Promise<Shown> {
    if (asked) return { lines: [], controls: asked };
    const out: Shown = { lines: [], controls: [] };
    await rail(out);
    const tab = (name: string, to: View) => ({ name, press: async () => { [view, field] = [to, null]; if (to === 'settings') await load(); } });
    await { meetings: meetingsShown, ears, settings: settingsShown }[view](out);
    out.controls.push(tab('Meetings', 'meetings'), tab('Ears', 'ears'), tab('Settings', 'settings'));
    return out;
  }

  async function press(name: string) {
    const { controls } = await shown();
    // The whole text, or else its beginning when only one control begins so.
    const begun = [...new Set(controls.filter((one) => one.name.startsWith(name)).map((one) => one.name))];
    const control = controls.find((one) => one.name === name) ?? (begun.length === 1 ? controls.find((one) => one.name === begun[0]) : undefined);
    if (!control) return begun.length ? `${name} begins ${begun.length} controls: ${begun.join(', ')}` : `no control: ${name}`;
    said = '';
    await control.press();
    return null;
  }

  return {
    deleted,
    async look() {
      const { lines, controls } = await shown();
      return [...lines, ...controls.map(({ name }) => `[${name}]`), ...said ? [said] : []].join('\n');
    },
    press,
    /** The keys of the page: the same as pressing the control that names them. */
    async key(key: string) {
      if (key === 'Escape') {
        [field, asked, picking, ear.no] = [null, null, false, false];
        return null;
      }
      if (view !== 'ears' || field || asked) return `the key ${key} does nothing here`;
      const k = key.toLowerCase();
      const names: Record<string, string> = { ' ': 'Space Again', tab: 'Tab Another sample', '/': '/ Find or add a person…', arrowleft: ear.no ? '← Back' : '← Undo' };
      if (names[k]) return press(names[k]);
      const { controls } = await shown();
      const control = controls.find((one) => one.name.startsWith(`${k} `));
      return control ? press(control.name) : `the key ${key} does nothing here`;
    },
    async type(text: string) {
      if (!field) return 'no field has the focus';
      const act = field;
      field = null;
      said = '';
      await act(text);
      return null;
    },
  };
}
