// Settings: languages, areas with their folders and the names to be spelled right. The files stay where they lie.
const set = { data: null, folders: {}, name: '', folder: '', learn: true, names: null };

async function loadSettings() {
  try { set.data = await api('/api/settings'); } catch (err) { toast(err.message, true); }
  renderSettings();
}

// What was saved is read back from the file; what was typed and not saved is kept.
async function change(path, body, done) {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json();
    if (r.status === 409) { set.data = d.now; set.folders = {}; set.names = null; toast(d.error, true); }
    else if (!r.ok) toast(d.error, true);
    else { set.data = d; done?.(); }
  } catch (err) { toast(err.message, true); }
  renderSettings();
  await refresh(true).catch(() => {});
}

const changeSetting = (what, done) => change('/api/settings', { version: set.data.version, change: what }, done);

function saveFolder(area) {
  const typed = (set.folders[area] ?? set.data.areas.find((a) => a.name === area).folder ?? '').trim();
  changeSetting({ folder: { area, folder: typed || null } }, () => delete set.folders[area]);
}

function renderSettings() {
  const main = $('set-main');
  const data = set.data;
  if (!data) return void put(main, '');
  const sr = (text) => `<span class="sr"> ${esc(text)}</span>`;
  const areaRows = data.areas.map((a) => `<div class="area-row"><b>${esc(a.name)}</b><input data-folder="${esc(a.name)}" title="Folder of ${esc(a.name)}" placeholder="no folder" value="${esc(set.folders[a.name] ?? a.folder ?? '')}" spellcheck="false"><button class="btn" data-save="${esc(a.name)}">Save${sr(a.name)}</button>
    <div class="area-note">${a.learns ? '' : '<span>teaches no voices</span>'}${a.takenBy ? `<span>Stays: ${esc(a.takenBy)}</span>` : `<button data-remove="${esc(a.name)}">Take out${sr(a.name)}</button>`}</div></div>`).join('');
  const html = (data.wrong
    ? `<div class="card"><p class="wrong">${esc(data.wrong)}</p></div>`
    : `<div class="card"><h2>Languages</h2><div class="toggles">${data.languages.map((l) => `<button class="toggle" data-lang="${esc(l.code)}" aria-pressed="${l.on}">${esc(l.name)}</button>`).join('')}</div></div>
    <div class="card"><h2>Areas</h2>${areaRows}
      <div class="area-new"><input id="new-name" title="New area name" placeholder="name" spellcheck="false" value="${esc(set.name)}"><input id="new-folder" title="New area folder" placeholder="folder" spellcheck="false" value="${esc(set.folder)}"><button class="toggle" id="new-learn" aria-pressed="${set.learn}">learn voices</button><button class="btn" id="new-add">Add an area</button></div></div>`)
    + `<div class="card"><h2>Names to be spelled right, one in a line</h2><textarea id="names" title="Names to be spelled right" spellcheck="false">${esc(set.names ?? data.glossary.text)}</textarea><button class="btn" id="save-names">Save${sr('names')}</button></div>
    <div><button class="btn" id="open-config">Open config.json</button></div>`;
  // The typed text is part of the html: it must not count as a change while it is typed.
  if (main._key === JSON.stringify([data, set.learn])) return;
  main._key = JSON.stringify([data, set.learn]);
  main._html = null;
  put(main, html);
  main.querySelectorAll('input, textarea').forEach((el) => (el.onclick = () => el.focus()));
  main.querySelectorAll('[data-lang]').forEach((b) => (b.onclick = () => changeSetting({ languages: data.languages.filter((l) => (l.code === b.dataset.lang ? !l.on : l.on)).map((l) => l.code) })));
  main.querySelectorAll('[data-folder]').forEach((el) => {
    el.oninput = () => (set.folders[el.dataset.folder] = el.value);
    el.onkeydown = (e) => { if (e.key === 'Enter') saveFolder(el.dataset.folder); };
  });
  main.querySelectorAll('[data-save]').forEach((b) => (b.onclick = () => saveFolder(b.dataset.save)));
  main.querySelectorAll('[data-remove]').forEach((b) => (b.onclick = () => changeSetting({ remove: b.dataset.remove })));
  if ($('new-add')) {
    $('new-name').oninput = (e) => (set.name = e.target.value);
    $('new-folder').oninput = (e) => (set.folder = e.target.value);
    $('new-learn').onclick = () => { set.learn = !set.learn; renderSettings(); };
    $('new-add').onclick = () => {
      if (!set.name.trim()) return toast('A new area needs a name.', true);
      changeSetting({ add: { name: set.name.trim(), folder: set.folder.trim() || null, learnVoices: set.learn } }, () => { set.name = ''; set.folder = ''; set.learn = true; main._key = ''; });
    };
  }
  $('names').oninput = (e) => (set.names = e.target.value);
  $('save-names').onclick = () => change('/api/glossary', { version: data.glossary.version, text: $('names').value }, () => { set.names = null; });
  $('open-config').onclick = async () => { try { await api('/api/settings/open', {}); } catch (err) { toast(err.message, true); } };
}
