import { textIn, walk } from './lib/tree.mjs';

const TOOLS = ['git', 'python', 'python3', 'swift', 'xcrun', 'xcode-select', 'make', 'cc', 'clang', 'strip', 'lipo'];

export async function check({ files: [file] }) {
  const { root } = await file.tree();
  const text = textIn(file);
  const out = [];
  for (const { node } of walk(root)) {
    if (node.type !== 'command') continue;
    const [name = '', ...words] = node.children.filter(({ named }) => named).map((one) => text(one).replace(/["']/g, ''));
    if (TOOLS.includes(name.replace(/^\/usr\/bin\//, ''))) out.push({ line: node.line, message: `starts ${name}, which on a Mac without Apple's command line tools only opens a window; that belongs into build, or into the Python that up made` });
    if (name === 'uv' && words[0] === 'venv' && !words.includes('--managed-python')) out.push({ line: node.line, message: 'lets uv try every python3 of the PATH, Apple\'s too; say --managed-python' });
  }
  return out;
}
