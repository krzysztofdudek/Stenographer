const HERE = ['127.0.0.1', 'localhost'];

export function check({ files: [file] }) {
  if (/(^|\/)LICENSE[^/]*$/.test(file.path)) return [];
  return file.lines.flatMap((text, index) => [...text.matchAll(/https?:\/\/([^/\s"'`<>?#\\)]*)/gi)]
    .filter(([, place]) => !HERE.includes(place.replace(/:[^@]*$/, '')))
    .map(([whole]) => ({ line: index + 1, message: `names ${whole || 'an address'}; only 127.0.0.1 and localhost, the sound goes nowhere` })));
}
