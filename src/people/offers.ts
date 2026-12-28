import type { Context } from './use-cases/context.ts';
import { ears } from './use-cases/ears.ts';
import { learn } from './use-cases/learn.ts';
import { peopleData } from './use-cases/overview.ts';
import { forgetPerson, renamePerson } from './use-cases/persons.ts';

export function peopleOf(context: Context) {
  const queue = ears(context);
  return {
    ears: queue,
    overview: () => peopleData(context),
    rename: (from: string, to: string) => queue.whenDone(() => renamePerson(context, from, to)),
    forget: (name: string) => queue.whenDone(() => forgetPerson(context, name)),
    finishChanges: queue.finishChanges,
    learn: () => queue.whenDone(() => learn(context)),
  };
}
