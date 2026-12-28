import type { Clock } from '../../ports/clock.ts';

export function systemClock(): Clock {
  return {
    now: () => new Date().toISOString(),
    local(moment) {
      const at = new Date(moment);
      return { year: at.getFullYear(), month: at.getMonth() + 1, day: at.getDate(), hour: at.getHours(), minute: at.getMinutes(), second: at.getSeconds() };
    },
    fromLocal: ({ year, month, day, hour, minute, second }) => new Date(year, month - 1, day, hour, minute, second).toISOString(),
    wait: (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); }),
  };
}
