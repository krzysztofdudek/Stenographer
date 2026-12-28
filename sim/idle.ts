// A day nobody moves in ends by itself. The hour is a real one: it is the person who is away.
import { makePace } from './pace.ts';

export async function idle(milliseconds: number, moves: () => number, wait?: Parameters<typeof makePace>[2]) {
  const pace = makePace({ idle: milliseconds }, 1, wait);
  for (;;) {
    const before = moves();
    await pace.take('idle');
    if (moves() === before) return;
  }
}
