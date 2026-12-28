import type { Clock, LocalTime } from '../../../src/shared/ports/clock.ts';

/** A clock that moves only when the world says so. Its zone is UTC. */
export function simulatedClock(first = '2031-03-10T09:00:00.000Z') {
  let now = Date.parse(first);
  const sleepers: { until: number; wake: () => void }[] = [];
  let slept = Promise.withResolvers<void>();
  const local = (moment: string): LocalTime => {
    const at = new Date(moment);
    return { year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, day: at.getUTCDate(), hour: at.getUTCHours(), minute: at.getUTCMinutes(), second: at.getUTCSeconds() };
  };
  const clock: Clock = {
    now: () => new Date(now).toISOString(),
    local,
    fromLocal: ({ year, month, day, hour, minute, second }) => new Date(Date.UTC(year, month - 1, day, hour, minute, second)).toISOString(),
    wait: (milliseconds) => (milliseconds <= 0 ? Promise.resolve() : new Promise((wake) => { sleepers.push({ until: now + milliseconds, wake }); slept.resolve(); slept = Promise.withResolvers(); })),
  };
  return {
    ...clock,
    /** Resolves when somebody begins to wait from now on. */
    asleep: () => slept.promise,
    pass(milliseconds: number) {
      now += milliseconds;
      for (const sleeper of sleepers.splice(0)) {
        if (sleeper.until <= now) sleeper.wake();
        else sleepers.push(sleeper);
      }
    },
  };
}
