import { isRefusal, refuse } from '../../shared/domain/result.ts';
import { locked, settingsNow } from '../../meetings/offers.ts';
import { aboutVoice, placeShare, unit, type Answer } from '../../voices/offers.ts';
import type { Context } from './context.ts';

/** The prints of the people made again from the answered samples, then every meeting named again with them. */
export async function learn(context: Context) {
  const settings = await settingsNow(context);
  if (isRefusal(settings)) return settings;
  const quiet = new Set((await context.meetings.all()).filter(({ meeting }) => settings.areas.find(({ name }) => name === meeting.area)?.learnVoices === false).map(({ meeting }) => meeting.id));
  const manual = new Map((await context.meetings.all()).map(({ meeting }) => [meeting.id, meeting.manual]));
  const named: Answer[] = [];
  for (const one of await context.voices.answers()) {
    if (aboutVoice(one, manual.get(one.meeting)) && one.label && !one.label.startsWith('?') && !one.label.startsWith('Guest') && !quiet.has(one.meeting) && (await context.voices.sample(one.clip))) named.push(one);
  }
  if (!named.length) return { people: 0, samples: 0, meetings: 0, left: 0 };
  const prints = await context.speech.clips(named.map((one) => one.clip));
  if ('failed' in prints) return refuse(prints.failed);

  const groups = new Map<string, { name: string; meeting: string; voice: string; list: { seconds: number; embedding: number[] }[] }>();
  let left = 0;
  named.forEach((one, at) => {
    const embedding = prints.embeddings[at];
    if (!embedding) return void left++;
    const voice = one.voice.slice(one.meeting.length + 1);
    const key = JSON.stringify([one.label, one.meeting, voice]);
    const group = groups.get(key) ?? { name: one.label, meeting: one.meeting, voice, list: [] };
    group.list.push({ seconds: one.end - one.start, embedding });
    groups.set(key, group);
  });
  if (!groups.size) return { people: 0, samples: 0, meetings: 0, left };
  const names = new Set([...groups.values()].map(({ name }) => name));
  const saved = await locked(context, 'person', async () => {
    let library = await context.voices.library();
    library.last = null;
    // What a person had before gives way to what their samples say; those without samples keep theirs.
    library.people = Object.fromEntries(Object.entries(library.people).filter(([name]) => !names.has(name)));
    if (names.has(settings.you)) library.me = [];
    for (const { name, meeting, voice, list } of groups.values()) {
      const mean = unit(list.map(({ embedding }) => embedding).reduce((all, one) => all.map((x, at) => x + one[at]!)));
      const print = { model: prints.model, seconds: list.reduce((total, one) => total + one.seconds, 0), embedding: mean };
      library = placeShare(library, settings.you, { meeting, voice, print }, name);
    }
    const written = (await context.voices.saveLibrary(library)) === 'disk-full' ? refuse('the disk is full') : null;
    context.voices.forgetRead();
    return written;
  });
  if (saved) return saved;
  const meetings = await context.meetings.relabelAll();
  return isRefusal(meetings) ? meetings : { people: names.size, samples: named.length - left, meetings, left };
}

