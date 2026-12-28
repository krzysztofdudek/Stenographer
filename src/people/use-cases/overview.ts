import { isRefusal } from '../../shared/domain/result.ts';
import { settingsNow } from '../../meetings/offers.ts';
import { personPrint } from '../../voices/offers.ts';
import type { Context } from './context.ts';

export async function peopleData(context: Context) {
  const settings = await settingsNow(context);
  if (isRefusal(settings)) return settings;
  const library = await context.voices.libraryNow();
  const meetings = (await context.meetings.all()).map(({ meeting }) => meeting);
  const answers = await context.voices.answersNow();
  const kept: { meeting: string; clip: string; name: string; text: string; at: string }[] = [];
  for (const { folder, meeting } of await context.meetings.all()) {
    const clips = new Set(await context.voices.samples(meeting.id));
    if (!clips.size) continue;
    for (const one of await context.store.utterances(folder)) {
      const clip = `${meeting.id}/${one.start.toFixed(2)}-${one.end.toFixed(2)}.wav`;
      if (clips.has(clip)) kept.push({ meeting: meeting.id, clip, name: one.speaker, text: one.text, at: one.at });
    }
  }
  const prints = Object.fromEntries([...Object.entries(library.people), [settings.you, library.me] as const].flatMap(([name, shares]) => {
    const print = personPrint(shares);
    return print ? [[name, print]] : [];
  }));
  return { you: settings.you, prints, meetings, answers, kept };
}
