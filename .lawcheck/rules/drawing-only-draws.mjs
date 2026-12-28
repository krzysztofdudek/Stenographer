const NAMES = ['app', 'idle', 'recording', 'transcribing', 'paused', 'failed'];
const DRAWS = /^(svg|g|defs|title|desc|style|use|symbol|path|rect|circle|ellipse|line|polyline|polygon|linearGradient|radialGradient|stop|pattern|marker|clipPath|mask|filter|fe(?!Image$)[A-Z]\w*)$/;
const REACHES = [
  /<!DOCTYPE|<!ENTITY|<\?xml-stylesheet|@import/gi,
  /\son\w+\s*=/gi,
  /\bhref\s*=\s*["']?(?!\s*["']?\s*#)/gi,
  /url\((?!\s*(?:["']|&quot;|&apos;)?\s*#)/gi,
];
// The name of a namespace is no address that anything opens.
const NAMESPACE = /\sxmlns(:[\w-]+)?\s*=\s*("[^"]*"|'[^']*')/g;

export function check({ files: [file] }) {
  if (file.path !== 'app/drawing/Icon.svg') return [{ message: 'is not Icon.svg; the app has one drawing' }];
  const whole = file.lines.join('\n');
  // Blanked and not cut, so that every place keeps its line.
  const text = whole.replace(NAMESPACE, (all) => all.replace(/[^\n]/g, ' '));
  const found = (pattern, what) => [...text.matchAll(pattern)].map((one) => ({ line: text.slice(0, one.index).split('\n').length, message: `${what(one)}; the drawing holds shapes alone` }));
  const out = [
    ...found(/<([A-Za-z][\w:.-]*)/g, ([, name]) => (DRAWS.test(name) ? '' : `holds <${name}>`)).filter(({ message }) => !message.startsWith(';')),
    ...found(/[\w+.-]+:\/\/[^\s"'<>)]*/g, ([address]) => `names ${address}`),
    ...REACHES.flatMap((pattern) => found(pattern, ([said]) => `reaches beyond itself with ${said.trim()}`)),
  ];
  const there = [...whole.matchAll(/<svg\b[^>]*>/g)].flatMap(([tag]) => (/\sviewBox\s*=/.test(tag) ? [/\sid\s*=\s*["']([^"']*)["']/.exec(tag)?.[1]] : []));
  for (const name of NAMES) if (there.filter((one) => one === name).length !== 1) out.push({ message: `has to hold one <svg id="${name}" viewBox="…">` });
  return out;
}
