import type { DrawnLine } from './meeting.ts';

const DRAWN = 2;
const PARTS = 1_000_000;

export const drawnKey = ({ start, end }: { start: number; end: number }) => `${start.toFixed(2)}-${end.toFixed(2)}`;

/**
 * The lines of a meeting drawn for a random check. The lowest `order` of all meetings is checked first, so a line stands
 * for as many lines as it was drawn from.
 */
export function drawLines(lines: { start: number; end: number }[], below: (count: number) => number): DrawnLine[] {
  const rest = [...lines];
  const drawn = Math.min(DRAWN, rest.length);
  return Array.from({ length: drawn }, () => {
    const [line] = rest.splice(below(rest.length), 1);
    const chance = (below(PARTS) + 1) / PARTS;
    return { line: drawnKey(line!), order: -Math.log(chance) * drawn / lines.length };
  });
}
