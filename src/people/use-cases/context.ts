import type { Clock } from '../../shared/ports/clock.ts';
import type { Ids } from '../../shared/ports/ids.ts';
import type { Meetings, Context as MeetingsContext } from '../../meetings/offers.ts';
import type { Voices } from '../../voices/offers.ts';

export type Context = {
  meetings: Meetings;
  voices: Voices;
  clock: Clock;
  ids: Ids;
  files: MeetingsContext['files'];
  settings: MeetingsContext['settings'];
  store: MeetingsContext['store'];
  speech: MeetingsContext['speech'];
};
