export function check({ files: [file] }) {
  const out = [];
  const say = (index, message) => out.push({ line: index + 1, message });
  let run = -1;
  file.lines.forEach((text, index) => {
    const uses = /^\s*(?:-\s+)?uses:\s*["']?([^\s"'#]+)/.exec(text)?.[1];
    if (uses && !/@[0-9a-f]{40}$/.test(uses)) say(index, `takes ${uses}; name an action by its whole commit, because a tag can be moved`);
    if (/pull_request_target|workflow_run/.test(text)) say(index, 'runs with the rights of this repository on what a stranger sent; use pull_request');
    if (/:\s*["']?write(-all)?\b/.test(text.replace(/(^|\s)#.*$/, ''))) say(index, 'may write; a workflow here only reads, and a release goes out from a Mac');
    const indent = text.search(/\S/);
    if (run >= 0 && indent >= 0 && indent <= run) run = -1;
    const begins = /^(\s*(?:-\s+)?)run:/.exec(text);
    if (begins) run = begins[1].length;
    if (run >= 0 && text.includes('${{')) say(index, 'puts a value into the text of a command; hand it over under env');
  });
  if (!/^permissions:\s*(\{\}|$)/m.test(file.text)) out.push({ message: 'says no permissions at its top, so it gets those of the repository; begin with contents: read' });
  return out;
}
