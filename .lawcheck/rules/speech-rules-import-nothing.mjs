import { child, textIn, walk } from './lib/tree.mjs';

const STANDARD = new Set(['__future__', 'collections', 'dataclasses', 'difflib', 'functools', 'itertools', 'json', 'math', 're', 'string', 'typing', 'unicodedata']);

export async function check({ files: [file] }) {
  if (!file.path.endsWith('.py')) return [];
  const { root } = await file.tree();
  const text = textIn(file);
  return [...walk(root)].flatMap(({ node }) => {
    const modules = node.type === 'import_statement' ? node.children.filter(({ field }) => field === 'name').map((one) => text(child(one, 'name') ?? one))
      : node.type === 'import_from_statement' ? [text(child(node, 'module_name'))]
        : node.type === 'identifier' && text(node) === '__import__' ? ['__import__'] : [];
    return modules.filter((name) => !STANDARD.has(name.split('.')[0])).map((name) => ({ line: node.line, message: `imports ${name}; the rules are pure, so models and the machine stay in the other two files` }));
  });
}
