import type { Description } from '../day.ts';

/** Set up, and nothing has happened yet. */
export const empty: Description = {
  you: 'Alice',
  config: { you: 'Alice', areas: [{ name: 'Work', folder: '~/notes' }, { name: 'Private', learnVoices: false }] },
  setUp: true,
  before: [],
};
