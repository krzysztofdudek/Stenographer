import { SCRIPT, TYPES } from './lib/project.mjs';
import { timeIn } from './lib/time.mjs';
import { child, textIn, walk } from './lib/tree.mjs';

const SWIFT_TYPES = ['app-rules', 'app-shell'];
const SWIFT = new Set(['Timer', 'scheduledTimer', 'makeTimerSource', 'asyncAfter', 'afterDelay', 'TimelineView', 'sleep', 'usleep', 'nanosleep',
  'DispatchTime', 'DispatchWallTime', 'ContinuousClock', 'SuspendingClock', 'CACurrentMediaTime', 'CFAbsoluteTimeGetCurrent', 'mach_absolute_time',
  'systemUptime', 'gettimeofday', 'clock_gettime', 'timeIntervalSinceNow', 'isDateInToday', 'isDateInTomorrow', 'isDateInYesterday',
  'random', 'randomElement', 'shuffle', 'shuffled', 'arc4random', 'arc4random_uniform', 'drand48', 'SystemRandomNumberGenerator']);

async function inSwift(file) {
  const { root } = await file.tree();
  const text = textIn(file);
  const out = new Map();
  for (const { node, parent } of walk(root)) {
    const name = text(node);
    if (node.type === 'identifier' && SWIFT.has(name)) out.set(node.line, name);
    if (node.type === 'identifier' && name === 'now' && node.field === 'member' && (parent.type === 'implicit_member_expression' || text(child(parent, 'base')) === 'Date')) out.set(node.line, text(parent));
    if (node.type === 'call_expression') {
      const made = text(child(node, 'function'));
      if (['Date', 'Date.init', 'UUID', 'UUID.init'].includes(made) && !child(node, 'arguments')?.children.some((one) => one.named)) out.set(node.line, `${made}()`);
    }
  }
  return [...out].map(([line, what]) => ({ line, what }));
}

export async function check({ files: [file] }) {
  let found = [];
  if (file.path.endsWith('.swift')) found = SWIFT_TYPES.includes(file.type) ? await inSwift(file) : [];
  // The page has no port: it may set a timer to ask again, and may not read the clock or roll a die.
  else if (SCRIPT.test(file.path)) found = (await timeIn(file)).filter(({ kind }) => file.type !== TYPES.screen || kind !== 'timer');
  return found.map(({ line, what }) => ({ line, message: `${what}; ask the clock, ids or random port` }));
}
