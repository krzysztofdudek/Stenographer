import { isUnnamed } from '../../shared/domain/names.ts';
import { VOICE_MODEL } from '../../shared/domain/voice.ts';
import type { Meeting } from '../../meetings/offers.ts';

type Given = {
  you: string;
  prints: Record<string, { seconds: number; meetings: number; model: string }>;
  meetings: Meeting[];
  answers: { label: string; clip: string; text: string; at: string; meeting: string }[];
  kept: { meeting: string; clip: string; name: string; text: string; at: string }[];
};

type Person = {
  name: string;
  meetings: { id: string; title: string; started: string; manual: boolean }[];
  areas: Record<string, number>;
  last: string | null;
};

export function peopleState({ you, prints, meetings, answers, kept }: Given) {
  const people = new Map<string, Person>();
  const get = (name: string) => people.get(name) ?? people.set(name, { name, meetings: [], areas: {}, last: null }).get(name)!;
  for (const name of Object.keys(prints)) get(name);
  let unnamed = 0;
  for (const meeting of meetings) {
    for (const name of Object.keys(meeting.speakers ?? {})) {
      if (isUnnamed(name)) {
        if (meeting.status === 'done') unnamed++;
        continue;
      }
      const person = get(name);
      person.meetings.push({ id: meeting.id, title: meeting.title ?? '', started: meeting.started, manual: Object.values(meeting.manual ?? {}).includes(name) });
      if (meeting.area) person.areas[meeting.area] = (person.areas[meeting.area] ?? 0) + 1;
      if (!person.last || meeting.started > person.last) person.last = meeting.started;
    }
  }
  return {
    unnamed,
    people: [...people.values()].map((person) => {
      const print = prints[person.name];
      const answered = answers.filter((one) => one.label === person.name);
      const clips = new Map(answered.map(({ clip, text, at, meeting }) => [clip, { clip, text, at, meeting }]));
      for (const { name, clip, text, at, meeting } of kept) if (name === person.name && !clips.has(clip)) clips.set(clip, { clip, text, at, meeting });
      return {
        name: person.name,
        me: person.name === you,
        area: Object.entries(person.areas).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
        meetings: person.meetings.sort((a, b) => b.started.localeCompare(a.started)),
        last: person.last,
        voice: print ? { seconds: print.seconds, meetings: print.meetings, current: print.model === VOICE_MODEL } : null,
        samples: answered.length,
        clips: [...clips.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5),
      };
    }).sort((a, b) => (b.last ?? '').localeCompare(a.last ?? '')),
  };
}
