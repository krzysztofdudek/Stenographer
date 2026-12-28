import { readFileSync } from 'node:fs';

const keys = ['rules', 'types', 'why', 'status', 'scope', 'context', 'companion', 'about', 'paths', 'content', 'may_use', 'waivers', 'language'];

export function check() {
  const document = readFileSync('docs/architecture.md', 'utf8');
  const ids = readFileSync('.lawcheck/law.yaml', 'utf8').matchAll(/^ +["']?([a-z0-9_-]+)["']?:(?=\s*(?:$|[#{&]))/gm);
  return [...ids]
    .map(([, id]) => id)
    .filter((id) => !keys.includes(id) && !document.includes(`\`${id}\``))
    .map((id) => ({ message: `docs/architecture.md does not name \`${id}\`` }));
}
