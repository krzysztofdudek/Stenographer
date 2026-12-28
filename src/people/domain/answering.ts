import { isPersonName } from '../../shared/domain/names.ts';
import type { Answer } from '../../voices/offers.ts';

export const KINDS = ['?guest', '?several', '?noise', '?dont-know', '?unknown'];

/** Whether the answer takes the name its voice had. */
export const takesAway = ({ label, guess, about }: Pick<Answer, 'label' | 'guess' | 'about'>) =>
  about === 'voice' && (label === '?several' || ((label === '?guest' || label === '?unknown') && isPersonName(guess)));

/** The name the answer gives its voice, if it gives one. */
export const givesName = ({ label, about }: Pick<Answer, 'label' | 'about'>) => (about === 'voice' && !label.startsWith('?') ? label : null);
