import { SCRIPT } from './lib/project.mjs';
import { child, isOwn, sourcesOf, textIn, walk } from './lib/tree.mjs';

async function installs(file) {
  const { root } = await file.tree();
  const text = textIn(file);
  return [...walk(root)].filter(({ node }) => {
    if (node.type !== 'command') return false;
    const name = text(child(node, 'name')).split('/').at(-1);
    return name === 'npx' || (['npm', 'pnpm', 'yarn'].includes(name) && ['install', 'i', 'ci', 'add', 'exec'].includes(text(child(node, 'argument'))));
  }).map(({ node }) => ({ line: node.line, message: 'installs a package from npm; the command runs on Node alone' }));
}

export async function check({ files: [file] }) {
  if (file.is('setup')) return installs(file);
  const say = (line, name) => ({ line, message: `imports ${name ?? 'a module by a computed name'}; only node: modules and own files, because up installs no npm` });
  if (SCRIPT.test(file.path)) return (await sourcesOf(file)).filter(({ name }) => name === null || !(isOwn(name) || name.startsWith('node:'))).map(({ line, name }) => say(line, name));
  return ((await file.uses()).uses ?? []).filter(({ kind }) => kind === 'outside').map(({ line }) => say(line, 'a package or an address'));
}
