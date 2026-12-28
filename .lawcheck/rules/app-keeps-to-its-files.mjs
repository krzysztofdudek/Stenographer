import { textIn, walk } from './lib/tree.mjs';

const THEIRS = /Transcript\.|voices\.json|labels\.jsonl|samples\//;

export async function check({ files: [file] }) {
  const { root } = await file.tree();
  const text = textIn(file);
  return [...walk(root)]
    .filter(({ node }) => ['string_content', 'string_fragment'].includes(node.type) && THEIRS.test(text(node)))
    .map(({ node }) => ({ line: node.line, message: `names "${text(node)}", a file of the command; hand the work to the command` }));
}
