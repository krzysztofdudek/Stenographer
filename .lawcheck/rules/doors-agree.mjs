import { readFileSync } from 'node:fs';

const NAME = 'stenographer';
const PORTABLE = 'plugin/plugin.json';
const CLAUDE = 'plugin/.claude-plugin/plugin.json';
const MARKETS = ['.claude-plugin/marketplace.json', '.cursor-plugin/marketplace.json'];
const KEYS = ['$schema', 'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords'];
const SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';
const read = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; } };

export function check({ files: [file] }) {
  const say = (message) => ({ message });
  const door = read(file.path);
  if (!door) return [say('is not JSON')];
  const first = read(PORTABLE);
  if (!first) return [say(`${PORTABLE} is not there or is not JSON, and every door repeats it`)];
  if (MARKETS.includes(file.path)) {
    const [one, ...more] = door.plugins ?? [];
    const right = door.name === `${NAME}-marketplace` && !more.length && one?.name === NAME && one.source === './plugin' && one.description === first.description;
    return right ? [] : [say(`has to be called ${NAME}-marketplace, as the typed commands say, and offer one plugin, ${NAME}, from ./plugin, with the description of ${PORTABLE}`)];
  }
  if (![PORTABLE, CLAUDE].includes(file.path)) return [say('is a door for no agent program the design names')];
  const out = Object.keys(door).filter((key) => !KEYS.includes(key)).map((key) => say(`has ${key}; the plugin holds one skill and starts nothing`));
  if (door.name !== NAME) out.push(say(`has to be called ${NAME}`));
  if (door.version !== read('package.json')?.version) out.push(say('has another version than package.json'));
  if (door.description !== first.description) out.push(say(`has another description than ${PORTABLE}`));
  if (file.path === PORTABLE && door.$schema !== SCHEMA) out.push(say(`has to name ${SCHEMA}, the form that all of its readers know`));
  return out;
}
