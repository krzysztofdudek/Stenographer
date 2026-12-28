import { refuse } from '../../shared/domain/result.ts';
import { NOT_THE_APPS } from '../domain/asks.ts';
import type { Context } from './context.ts';

/** The app alone decides; this only hands the wish over. */
export async function askApp({ appRequests }: Context, ask: string, area: string) {
  if (ask !== 'stop' && ask !== 'setup' && !(ask === 'record' && area)) return refuse('that is nothing the app can be asked');
  const answer = await appRequests.ask(ask === 'record' ? { ask, area } : { ask });
  if (answer === 'done') return null;
  return refuse(answer === 'no-app' ? NOT_THE_APPS : answer.refused);
}
