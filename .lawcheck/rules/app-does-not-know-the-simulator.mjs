import { OWN_WORDS } from './lib/allowed.mjs';
import { TYPES } from './lib/project.mjs';
import { textIn, walk } from './lib/tree.mjs';

const NAME = /^((is|in|use|for|as) )?(simulated|simulation|simulator|demo|mock|mocked|fake)( mode)?$|^(is|in) test( mode)?$|^(test mode|node env)$/;
const FLAG = /(^|\s)--?(demo|mock|fake|simulat)/;
const spaced = (name) => name.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ').trim().toLowerCase();

export async function check({ files: [file], repo }) {
  const folders = new Set(repo.filesOf(TYPES.simulator).map((path) => path.split('/').at(-2)));
  const { root } = await file.tree();
  const text = textIn(file);
  const leads = (said) => FLAG.test(said) || [...folders].some((folder) => said.startsWith(`${folder}/`) || said.includes(`/${folder}/`));
  const knows = (word) => NAME.test(spaced(word)) && !OWN_WORDS[word]?.trim();
  const asked = ({ parent }, above) => ['index', 'subscript'].includes(parent.field) || ['binary_expression', 'switch_case', 'comparison_operator', 'infix_expression', 'case_pattern'].includes(above?.type);
  const parents = new Map([...walk(root)].map(({ node, parent }) => [node, parent]));
  const names = ({ node, parent }) => {
    if (['string_fragment', 'string_content', 'raw_string'].includes(node.type)) return leads(text(node).replace(/^'|'$/g, '')) || (asked({ parent }, parents.get(parent)) && knows(text(node)));
    if (node.type === 'word') return leads(text(node));
    return /identifier|variable_name/.test(node.type) && knows(text(node));
  };
  const out = [...walk(root)].filter(names).map(({ node }) => ({ line: node.line, message: `names "${text(node)}"; what differs in a simulator is handed in by the simulator, never asked about here` }));
  if (file.type === TYPES.composition && !folders.size) out.push({ message: `the law finds no file of the type ${TYPES.simulator}, so this rule cannot tell who names it; build one, or mend the paths of that type` });
  return out;
}
