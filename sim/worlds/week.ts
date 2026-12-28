import type { Description } from '../day.ts';

type Line = [who: string, text: string, soundsLike?: string];

const said = (who: string, start: number, text: string, soundsLike?: string) => ({ who, start, end: start + 8, text, ...(soundsLike ? { soundsLike } : {}) });
const meeting = (day: number, title: string, others: Line[], area = 'Work') => ({
  area,
  started: `2031-03-0${day}T10:00:00.000Z`,
  windows: [`Meeting compact view | ${title}`],
  tracks: { mic: [said('Alice', 0, `Let us start ${title}.`)], app: others.map(([who, text, soundsLike], at) => said(who, 10 + at * 10, text, soundsLike)) },
});

/**
 * A week before the first day. Carol says much in several meetings and nobody has named them; Dan's voice was named
 * Bob once, so all of Dan's lines carry that name; Private teaches no voices; lines are drawn for the random checks.
 */
export const week: Description = {
  you: 'Alice',
  config: { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }, { name: 'Private', learnVoices: false }] },
  setUp: true,
  before: [
    meeting(3, 'Planning', [['Dan', 'The release is on Monday.'], ['Carol', 'The tests are not ready, and here is why.'], ['Carol', 'Two of them fail on the new machine.']]),
    meeting(4, 'Standup', [['Dan', 'The printer is out of paper.'], ['Dan', 'I will order some today.']]),
    meeting(5, 'Review', [['Carol', 'The tests are ready now.'], ['Carol', 'I would still wait a day.'], ['Carol', 'Then we are sure.']]),
    meeting(6, 'Garden', [['Erin', 'The tomatoes need water.']], 'Private'),
    meeting(7, 'Retro', [['Dan', 'We were late twice.'], ['Carol', 'Once, I think, and by an hour.']]),
  ],
  // Dan's voice, named Bob by mistake.
  named: [[0, 'Speaker 1', 'Bob']],
  // Two lines and their chances for each meeting, one for Garden: the first of Retro is checked first.
  drawn: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 999_999, 0, 0],
};
