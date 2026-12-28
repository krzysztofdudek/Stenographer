import { earsState } from './people/screens/ears.state.ts';
import { peopleState } from './people/screens/people.state.ts';
import { areasState, meetingDetail, meetingRow, statusState } from './meetings/screens/meetings.state.ts';
import { settingsState } from './meetings/screens/settings.state.ts';
import { meetingsOf, type Context } from './meetings/offers.ts';
import { peopleOf } from './people/offers.ts';
import type { SampleStore } from './voices/ports/sample-store.ts';
import type { VoiceStore } from './voices/ports/voice-store.ts';
import { voicesOf } from './voices/offers.ts';
import { isRefusal } from './shared/domain/result.ts';
import { DEFAULTS } from './shared/domain/settings.ts';

export type Ports = Omit<Context, 'voices'> & { voiceStore: VoiceStore; sampleStore: SampleStore };

export function makeApp({ voiceStore, sampleStore, ...ports }: Ports) {
  const voices = voicesOf({ store: voiceStore, samples: sampleStore });
  const meetings = meetingsOf({ ...ports, voices });
  const people = peopleOf({ ...ports, meetings, voices });

  // A change by a person first finishes what an answer or a renaming left pending.
  const after = <A extends unknown[], R>(change: (...given: A) => Promise<R>) => async (...given: A) => (await people.finishChanges()) ?? change(...given);
  const settingsShown = (result: Awaited<ReturnType<typeof meetings.changeSetting>>) =>
    isRefusal(result) ? result : 'changed' in result ? { changed: result.changed, now: settingsState(result.now) } : settingsState(result);

  return {
    meetings: {
      ...meetings,
      nameSpeaker: after(meetings.nameSpeaker),
      nameVoice: after(meetings.nameVoice),
      markAbsent: after(meetings.markAbsent),
      delete: after(meetings.delete),
      move: after(meetings.move),
    },
    people,
    /** What a page server does when it has started. */
    start() {
      people.ears.start();
    },
    async port() {
      const read = await ports.settings.read();
      return read.state === 'right' ? read.settings.port : DEFAULTS.port;
    },
    async tidy() {
      return (await people.finishChanges()) ?? meetings.tidy();
    },
    async changeSetting(version: string, change: unknown) {
      return settingsShown(await meetings.changeSetting(version, change));
    },
    async saveNames(version: string, text: string) {
      return settingsShown(await meetings.saveNames(version, text));
    },
    screens: {
      settings: async () => settingsState(await meetings.settingsWindow()),
      async areas() {
        const read = await meetings.areas();
        return isRefusal(read) ? read : areasState(read);
      },
      status: async () => statusState(await meetings.status()),
      meetings: async () => (await meetings.rows()).map(meetingRow),
      async meeting(id: string) {
        const found = await meetings.one(id);
        return isRefusal(found) ? found : meetingDetail(found);
      },
      async people() {
        const data = await people.overview();
        return isRefusal(data) ? data : peopleState(data);
      },
      async ears() {
        const seen = await people.ears.look();
        return isRefusal(seen) ? seen : earsState(seen);
      },
    },
  };
}

export type App = ReturnType<typeof makeApp>;
