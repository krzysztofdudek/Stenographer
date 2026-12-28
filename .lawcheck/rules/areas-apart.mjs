const USES = { voices: [], meetings: ['voices'], people: ['meetings', 'voices'], shared: [] };
const areaOf = (path) => /^src\/([^/]+)\//.exec(path)?.[1];

export async function check({ files: [file] }) {
  const own = areaOf(file.path);
  const { uses } = await file.uses();
  const out = [];
  for (const use of uses ?? []) {
    const area = use.kind === 'file' && areaOf(use.file);
    if (!area || area === own || !Object.hasOwn(USES, area)) continue;
    const say = (why) => out.push({ line: use.line, message: `reaches ${use.file}; ${why}` });
    if (area === 'shared') {
      if (!/^src\/shared\/(ports|domain)\//.test(use.file)) say('of shared only ports/ and domain/ are open');
    } else if (!USES[own]?.includes(area)) say(`${own} does not use ${area}; meetings uses voices, people uses both, nothing else uses an area`);
    else if (use.file !== `src/${area}/offers.ts`) say(`the way into ${area} is its offers.ts`);
  }
  return out;
}
