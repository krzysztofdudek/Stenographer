// The window: meetings, people, Ears (ears.js) and settings (settings.js), under a lens of one area. Draws what its own
// server (doors/http.ts) says.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const api = async (path, body) => {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || r.statusText);
  return d;
};
let ME = '';
const UNNAMED = /^Speaker \d+$/;
const PALETTE = ['#F8D794', '#E8A96B', '#C98466', '#B9A27A', '#A9B07E', '#D9B2A0', '#9C8F7A', '#D8C38E', '#B98F7E'];
const color = (n) => (n === ME ? '#E7DECB' : UNNAMED.test(n) ? '' : PALETTE[[...n].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length]);
const initials = (n) => { if (UNNAMED.test(n)) return '?'; const w = n.split(/\s+/).filter((x) => /\p{L}/u.test(x[0])); return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); };
const avatar = (n, cls = '') => `<span class="av ${cls} ${UNNAMED.test(n) ? 'unknown' : ''}" style="background:${color(n)}">${esc(initials(n))}</span>`;
const clock = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}`; };
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
const hour = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const areaOf = (x) => x.area || '';
const areaNames = () => areas.map((a) => a.name);
const areaCopies = (name) => !!areas.find((a) => a.name === name)?.copy;
const STATUS = { recording: 'recording', recorded: 'waiting', transcribing: 'transcribing', done: '', empty: 'no speech', failed: 'failed' };

const VIEWS = ['meetings', 'people', 'ears', 'settings'];
let state = { view: 'meetings', lens: 'all', meeting: null, person: null };
let meetings = [], people = { people: [], unnamed: 0 }, detail = null, areas = [], wrong = '';
const audio = new Audio();

function toast(text, bad) { const t = $('toast'); t.textContent = text; t.className = `toast on${bad ? ' bad' : ''}`; clearTimeout(t._h); t._h = setTimeout(() => (t.className = 'toast'), 3000); }
// Drawn again only when it differs: a redraw would take a field or a button from under the fingers.
function put(el, html) { if (el._html === html) return false; el._html = html; el.innerHTML = html; return true; }
function confirmBox(title, text, yes = 'Yes') {
  return new Promise((done) => {
    $('d-title').textContent = title; $('d-text').textContent = text; $('d-yes').textContent = yes; $('veil').classList.add('on');
    const close = (v) => { $('veil').classList.remove('on'); done(v); };
    $('d-yes').onclick = () => close(true); $('d-no').onclick = () => close(false);
  });
}

// ------------------------------------------------------------------ routing
function go(view, arg) {
  state.view = view;
  if (view === 'meetings' && arg !== undefined) state.meeting = arg;
  if (view === 'people' && arg !== undefined) state.person = arg;
  if (view !== 'ears') audio.pause();
  const a = view === 'meetings' ? state.meeting : view === 'people' ? state.person : null;
  history.replaceState(null, '', `#${view}${a ? '/' + encodeURIComponent(a) : ''}`);
  if (view === 'meetings' && arg !== undefined) { loadMeeting().then(render); return; }
  render();
  if (view === 'ears') loadEars();
  if (view === 'settings') loadSettings();
}
function fromHash() {
  const [v, a] = location.hash.slice(1).split('/');
  if (!VIEWS.includes(v)) return;
  state.view = v;
  if (a && v === 'meetings') state.meeting = decodeURIComponent(a);
  if (a && v === 'people') state.person = decodeURIComponent(a);
}
window.addEventListener('hashchange', () => { fromHash(); go(state.view, state.view === 'meetings' ? state.meeting : undefined); });

// ------------------------------------------------------------------ lens and rail
function inLens(x) { return state.lens === 'all' || areaOf(x) === state.lens; }
const personInLens = (p) => state.lens === 'all' || !p.area || p.area === state.lens;
function renderRail() {
  const counts = Object.fromEntries(areaNames().map((a) => [a, 0]));
  for (const x of meetings) counts[areaOf(x)] = (counts[areaOf(x)] || 0) + 1;
  const mark = (c) => [c[0] || '?', areas.find((a) => a.name === c)?.learns === false ? '#E7DECB' : '#E8A96B'];
  $('lens').innerHTML = `<button data-l="all" class="${state.lens === 'all' ? 'on' : ''}"><span class="mk" style="background:var(--gold)">✦</span>All<span class="cnt">${meetings.length || ''}</span></button>`
    + Object.entries(counts).map(([c, n]) => { const [k, bg] = mark(c); return `<button data-l="${esc(c)}" class="${state.lens === c ? 'on' : ''}"><span class="mk" style="background:${bg}">${esc(k)}</span>${esc(c)}<span class="cnt">${n || ''}</span></button>`; }).join('');
  $('lens').querySelectorAll('button').forEach((b) => (b.onclick = async () => {
    state.lens = b.dataset.l;
    if (!meetings.some((m) => m.id === state.meeting && inLens(m))) { state.meeting = meetings.find((m) => inLens(m) && m.status === 'done')?.id || meetings.find(inLens)?.id || null; await loadMeeting(); }
    render();
  }));
  $('nav').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === state.view));
  $('b-meetings').textContent = meetings.filter(inLens).length || '';
  $('b-people').textContent = people.people.filter(personInLens).length || '';
  $('b-ears').textContent = ear.data?.waiting || '';
}
$('nav').querySelectorAll('button').forEach((b) => (b.onclick = () => go(b.dataset.v)));

// ------------------------------------------------------------------ the app's state: record, stop, finish the setup
const rail = { status: null, areas: null, busy: false };
const NOT_THE_APPS = 'Record from the menu or the app\u2019s window.';

async function status() {
  try { rail.status = await api('/api/status'); } catch { rail.status = null; }
  renderRec();
}

function renderRec() {
  const s = rail.status;
  const box = $('rec');
  let look = '', line, more = '', action = '';
  const button = (id, text) => (s.asks ? `<button class="btn" id="${id}" ${rail.busy ? 'disabled' : ''}>${text}</button>` : `<small>${NOT_THE_APPS}</small>`);
  if (!s) { line = 'Unknown'; more = 'the window does not answer'; }
  else if (!s.running) line = 'The app does not run: nothing is recorded. Run stenographer up.';
  else if (s.setupDone === false) { line = 'Not set up yet: nothing is recorded.'; action = button('rec-setup', 'Finish setting up\u2026'); }
  else if (s.recording && s.byHand) { look = 'live'; line = `Recording by hand since ${hour(s.since)}`; action = button('rec-stop', 'Stop'); }
  else if (s.recording) { look = 'live'; line = `Recording since ${hour(s.since)}, until the call ends.`; }
  else if (s.microphone === 'not allowed') line = 'The microphone is not allowed: System Settings \u2192 Privacy &amp; Security';
  else {
    const waiting = (s.queued || []).length;
    if (s.transcribing) { look = 'busy'; line = `Transcribing${waiting ? `, ${waiting} more waiting` : ''}`; }
    else if (s.paused) line = s.pausedUntil && s.pausedUntil !== 'forever' ? `Paused until ${hour(s.pausedUntil)}` : 'Paused until you resume';
    else line = 'Waiting for a call';
    action = rail.areas && s.asks
      ? `<div class="rec-areas">${rail.areas.map((name) => `<button class="btn" data-area="${esc(name)}" ${rail.busy ? 'disabled' : ''}>${esc(name)}</button>`).join('')}</div>`
      : button('rec-now', 'Record now');
  }
  box.className = `rec ${look}`;
  if (!put(box, `<span class="dot"></span><div>${line}${more ? `<small>${more}</small>` : ''}${action}</div>`)) return;
  if ($('rec-setup')) $('rec-setup').onclick = () => ask({ ask: 'setup' });
  if ($('rec-stop')) $('rec-stop').onclick = () => ask({ ask: 'stop' });
  if ($('rec-now')) $('rec-now').onclick = async () => {
    try { rail.areas = (await api('/api/settings')).areas.map((a) => a.name); } catch (err) { toast(err.message, true); }
    renderRec();
  };
  box.querySelectorAll('[data-area]').forEach((b) => (b.onclick = () => ask({ ask: 'record', area: b.dataset.area })));
}

async function ask(body) {
  rail.busy = true; renderRec();
  try { await api('/api/app', body); } catch (err) { toast(err.message, true); }
  rail.busy = false; rail.areas = null;
  await status();
  // The app writes its state every two seconds.
  setTimeout(status, 2500);
}

// ------------------------------------------------------------------ meetings
function renderList() {
  const rows = meetings.filter(inLens);
  if (wrong) { $('mlist').innerHTML = `<div class="empty">${esc(wrong)}</div>`; return; }
  if (!rows.length) { $('mlist').innerHTML = '<div class="empty">No meetings.</div>'; return; }
  let last = '', html = '';
  for (const m of rows) {
    const d = m.started ? day(m.started) : '';
    if (d !== last) { html += `<div class="day">${esc(d)}</div>`; last = d; }
    const st = STATUS[m.status] ?? m.status;
    const who = m.speakers.filter((n) => n !== ME).slice(0, 4);
    html += `<button class="m ${state.meeting === m.id ? 'on' : ''}" data-id="${esc(m.id)}"><b class="${m.status === 'empty' ? 'muted' : ''}">${esc(m.title)}</b><div class="row">${m.started ? hour(m.started) : ''}${m.minutes ? ` · ${m.minutes} min` : ''}`
      + `${st ? `<span class="chip ${m.status === 'failed' ? 'bad' : m.status === 'done' ? '' : 'g'}" style="margin-left:auto">${esc(st)}</span>` : `<span class="stack" style="margin-left:auto">${who.map((n) => avatar(n, 'sm')).join('')}</span>`}</div></button>`;
  }
  $('mlist').innerHTML = html;
  $('mlist').querySelectorAll('.m').forEach((b) => (b.onclick = () => go('meetings', b.dataset.id)));
}

async function loadMeeting() {
  if (!state.meeting) { detail = null; return; }
  try { detail = await api(`/api/meeting?id=${encodeURIComponent(state.meeting)}`); } catch { detail = null; }
}

function renderMeeting() {
  if (!detail) { $('mdetail').innerHTML = '<div class="empty">Pick a meeting from the list.</div>'; $('mside').innerHTML = ''; return; }
  const m = detail;
  const len = m.length || 1;
  const langs = [...new Set(m.utterances.map((u) => u.lang).filter(Boolean))];
  const unclear = m.utterances.filter((u) => u.unclear).length;
  const lane = m.utterances.map((u) => `<span style="left:${(100 * u.start) / len}%;width:${Math.max(0.3, (100 * (u.end - u.start)) / len)}%;background:${color(u.speaker) || 'var(--gray2)'}"></span>`).join('');
  let prev = null;
  const tx = m.utterances.map((u, k) => {
    const cont = prev && prev.speaker === u.speaker && u.start - prev.end < 4;
    prev = u;
    const now = state.now && state.now.id === m.id && state.now.k === k;
    return `<div class="u ${cont ? 'cont' : ''} ${now ? 'now' : ''}" data-k="${k}"><span class="ts">${clock(u.start)}</span>${avatar(u.speaker)}<div><div class="who">${esc(u.speaker)} <em>${u.track === 'mic' ? 'your microphone' : esc(u.lang || '')}</em></div><span class="${u.unclear ? 'unclear' : ''}">${esc(u.text)}</span></div></div>`;
  }).join('');
  $('mdetail').innerHTML = `<div class="mhead"><div class="kicker">${esc([areaOf(m), m.app, m.started ? `${day(m.started)}, ${hour(m.started)}` : ''].filter(Boolean).join(' · '))}</div>
    <h3>${esc(m.title)}</h3><div class="chips">${m.minutes ? `<span class="chip">${m.minutes} min</span>` : ''}${langs.length ? `<span class="chip">${esc(langs.join(' · '))}</span>` : ''}${unclear ? `<span class="chip">${unclear} unclear</span>` : ''}
    ${m.status !== 'done' ? `<span class="chip ${m.status === 'failed' ? 'bad' : 'g'}">${esc(STATUS[m.status] || m.status)}</span>` : ''}${m.audio ? '' : '<span class="chip">recording removed</span>'}</div>
    ${[m.error, m.copyError && `The copy failed: ${m.copyError}`].filter(Boolean).map((why) => `<p class="muted" style="font-size:12.5px">${esc(why)}</p>`).join('')}
    ${m.utterances.length ? `<div class="lane" id="lane">${lane}<div class="head" id="head"></div></div>` : ''}</div>
    <div class="tx">${tx || '<div class="empty">No transcript.</div>'}</div>`;
  $('mdetail').querySelectorAll('.u').forEach((el) => (el.onclick = () => { if (!String(getSelection())) play(+el.dataset.k); }));
  const ln = $('lane');
  if (ln) ln.onclick = (e) => { const r = ln.getBoundingClientRect(); const t = ((e.clientX - r.left) / r.width) * len; const k = m.utterances.findIndex((u) => u.end >= t); if (k >= 0) { play(k); $('mdetail').querySelector(`.u[data-k="${k}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };

  const total = Object.values(m.share).reduce((a, b) => a + b, 0) || 1;
  const spk = Object.entries(m.share).sort((a, b) => b[1] - a[1]).map(([n, s]) => `<div class="spk">${avatar(n)}<div><span class="n" data-n="${esc(n)}" title="${n === ME ? 'You, from your microphone' : 'Click to name'}">${esc(n)}</span><div class="bar"><i style="width:${(100 * s) / total}%;background:${color(n) || 'var(--gray2)'}"></i></div></div><span class="mono muted" style="font-size:11px">${Math.round((100 * s) / total)}%</span></div>`).join('');
  const retry = m.status === 'failed' && m.audio;
  $('mside').innerHTML = `<div class="card"><h2>Who spoke</h2>${spk || '<div class="muted">nobody</div>'}<p class="muted" style="font-size:11.5px;margin:10px 0 0">Click a name or a “Speaker” to name them. The name goes to that voice in every meeting. An empty name and Enter: that person was not here.</p></div>
    <div class="card actions"><h2>Meeting</h2>
      <button class="btn" data-a="transcript" ${m.status === 'done' ? '' : 'disabled'}>Open the transcript</button>
      <button class="btn" data-a="folder">Show the folder</button>
      ${retry ? '<button class="btn" data-a="retry">Transcribe again</button>' : ''}
      ${['recording', 'transcribing'].includes(m.status) ? '' : areaNames().filter((c) => c !== areaOf(m)).map((c) => `<button class="btn" data-a="move" data-c="${esc(c)}">Move to: ${esc(c)}…</button>`).join('')}
      ${m.status === 'recording' ? '' : '<button class="btn danger" data-a="delete">Delete…</button>'}</div>`;
  $('mside').querySelectorAll('.spk .n').forEach((el) => { if (el.dataset.n !== ME) el.onclick = () => editSpeaker(el); });
  $('mside').querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => meetingAction(b.dataset.a, b.dataset.c)));
}

function play(k) {
  const u = detail.utterances[k];
  state.now = { id: detail.id, k };
  $('mdetail').querySelectorAll('.u').forEach((el) => el.classList.toggle('now', +el.dataset.k === k));
  if (!detail.audio) return toast('The recording of this meeting is removed; the transcript stays.');
  audio.src = `/api/play?id=${encodeURIComponent(detail.id)}&track=${u.track}&start=${u.start}&end=${u.end}`;
  audio.play().catch(() => {});
  const h = $('head'); if (h) { h.style.display = 'block'; h.style.left = `${(100 * u.start) / (detail.length || 1)}%`; }
}

function editSpeaker(el) {
  const from = el.dataset.n;
  const names = people.people.map((p) => p.name).filter((n) => n !== ME);
  el.outerHTML = `<input id="ed" list="names" value="${UNNAMED.test(from) ? '' : esc(from)}" placeholder="Name"><datalist id="names">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`;
  const ed = $('ed'); ed.focus(); ed.select();
  ed.onkeydown = async (e) => {
    if (e.key === 'Escape') return renderMeeting();
    if (e.key !== 'Enter') return;
    const to = ed.value.trim();
    if (to === from || (!to && UNNAMED.test(from))) return renderMeeting();
    try {
      if (!to) { await api('/api/meeting/absent', { id: detail.id, name: from }); toast(`${from}: was not at this meeting`); return void (await refresh(true)); }
      const r = await api('/api/meeting/name', { id: detail.id, from, to }); toast(`${to}: named, meetings updated: ${r.changed}`); await refresh(true);
    }
    catch (err) { toast(err.message, true); renderMeeting(); }
  };
  ed.onblur = () => setTimeout(() => { if ($('ed')) renderMeeting(); }, 150);
}

async function meetingAction(a, area) {
  const m = detail;
  try {
    if (a === 'transcript' || a === 'folder') return void (await api('/api/meeting/show', { id: m.id, what: a }));
    if (a === 'retry') { await api('/api/meeting/retry', { id: m.id }); toast('Transcribing again: a few minutes.'); return void setTimeout(() => refresh(true), 1500); }
    if (a === 'move') {
      const copies = [areaCopies(areaOf(m)) ? `The copy in the folder of ${areaOf(m)} will be removed.` : '', areaCopies(area) ? `The transcript will be copied to the folder of ${area}.` : ''].filter(Boolean).join(' ');
      if (!(await confirmBox(`Move “${m.title}” to ${area}?`, copies || 'The recording and the transcript stay on this computer.', 'Move'))) return;
      const { result: moved } = await api('/api/meeting/move', { id: m.id, area });
      toast(`Moved to ${area}.${moved.slice(moved.indexOf('.') + 1 || moved.length)}`);
      return void (await refresh(true));
    }
    if (a === 'delete') {
      if (!(await confirmBox(`Delete “${m.title}”?`, 'The recording and the transcript, the copy in the area folder, and the voice prints and samples of this meeting will be removed. This cannot be undone.', 'Delete'))) return;
      const { result: gone } = await api('/api/meeting/delete', { id: m.id });
      if (gone.includes('. ')) toast(gone.slice(gone.indexOf('. ') + 2));
      toast('Deleted.');
      state.meeting = null; await refresh(true);
    }
  } catch (err) { toast(err.message, true); }
}

// ------------------------------------------------------------------ people
function renderPeople() {
  const list = people.people.filter(personInLens);
  const strength = (p) => Math.min(5, Math.ceil(((p.voice ? 1 : 0) + p.samples / 4 + p.meetings.length / 3)));
  const cards = list.map((p) => `<button class="card person ${state.person === p.name ? 'on' : ''}" data-n="${esc(p.name)}">${avatar(p.name)}<div class="n">${esc(p.name)}</div>`
    + `<div class="meta">${esc(p.area || '')}${p.area ? ' · ' : ''}meetings: ${p.meetings.length}${p.samples ? ` · samples: ${p.samples}` : ''}</div>`
    + `<div class="voice">${[0, 1, 2, 3, 4].map((x) => `<i class="${x < strength(p) ? 'f' : ''}"></i>`).join('')}</div><div class="meta" style="margin-top:8px">${p.last ? `last: ${day(p.last)}` : 'not heard yet'}${p.voice ? '' : ' · no voice'}</div></button>`).join('');
  const unknown = people.unnamed ? `<button class="card person unknown" id="toears"><span class="av unknown">?</span><div class="n">No name</div><div class="meta">voices in meetings: ${people.unnamed}</div><div class="meta" style="margin-top:8px">name them in Ears →</div></button>` : '';
  $('pgrid').innerHTML = wrong ? `<div class="empty">${esc(wrong)}</div>` : cards + unknown || '<div class="empty">Nobody yet.</div>';
  $('pgrid').querySelectorAll('.person[data-n]').forEach((b) => (b.onclick = () => go('people', b.dataset.n)));
  if ($('toears')) $('toears').onclick = () => go('ears');
  renderPerson();
}

function renderPerson() {
  const p = people.people.find((x) => x.name === state.person);
  if (!p) { $('pdetail').innerHTML = '<div class="empty">Pick a person.</div>'; return; }
  const v = p.voice;
  $('pdetail').innerHTML = `<div style="display:flex;gap:14px;align-items:center">${avatar(p.name, 'lg')}<div><div class="kicker" style="margin:0 0 4px">${esc(p.area || 'person')}</div><div style="font-size:20px;font-weight:700">${esc(p.name)}</div></div></div>
    ${p.me ? '<p class="muted" style="font-size:12.5px;margin-top:16px">This is you. Your voice comes from your microphone, so the name is not changed here.</p>' : `<h2 style="margin-top:20px">Name</h2><div class="field"><input id="pname" value="${esc(p.name)}"><span class="mono muted" style="font-size:10.5px">Enter: everywhere</span></div>`}
    <h2>Voice</h2><div class="muted" style="font-size:12.5px;margin-bottom:6px">${v ? `recognised · ${Math.round(v.seconds / 60) || '<1'} min of speech${v.meetings ? `, meetings: ${v.meetings}` : ''}` : 'not recognised: no voice print (name them in a meeting or in Ears)'}${p.samples ? ` · your samples: ${p.samples}` : ''}</div>
    ${p.clips.map((c) => `<div class="sample"><button class="p" data-clip="${esc(c.clip)}"><svg viewBox="0 0 10 10"><path d="M2 1l7 4-7 4z"/></svg></button><span>${c.text ? `“${esc(c.text.slice(0, 80))}”` : '<span class="muted">sample</span>'}</span></div>`).join('')}
    <h2 style="margin-top:18px">Where they speak</h2>${p.meetings.slice(0, 8).map((m) => `<button class="link" data-m="${esc(m.id)}"><span>${esc(m.title)}</span><span class="mono muted" style="font-size:11px">${m.started ? day(m.started) : ''}</span></button>`).join('') || '<div class="muted">nowhere yet</div>'}
    ${p.me ? '' : '<div style="display:flex;gap:8px;margin-top:18px"><button class="btn danger" id="forget">Forget this person…</button></div>'}`;
  $('pdetail').querySelectorAll('[data-clip]').forEach((b) => (b.onclick = () => { audio.src = `/api/sample?clip=${encodeURIComponent(b.dataset.clip)}`; audio.play().catch(() => {}); }));
  $('pdetail').querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => go('meetings', b.dataset.m)));
  const input = $('pname');
  if (input) input.onkeydown = async (e) => {
    if (e.key !== 'Enter') return;
    const to = input.value.trim();
    if (!to || to === p.name) return;
    const exists = people.people.some((x) => x.name === to);
    if (exists && !(await confirmBox(`Merge ${p.name} into ${to}?`, `They are the same person: voices, samples and names in meetings go to “${to}”.`, 'Merge'))) return;
    try { const r = await api('/api/person/rename', { from: p.name, to }); toast(`${r.merged ? 'Merged' : 'Renamed'}, meetings updated: ${r.meetings}`); state.person = to; await refresh(true); }
    catch (err) { toast(err.message, true); }
  };
  const f = $('forget');
  if (f) f.onclick = async () => {
    if (!(await confirmBox(`Forget ${p.name}?`, 'Their name, voice print and samples are deleted and cannot come back. Meetings will show “Speaker N”, and one titled by their name alone becomes “Meeting”; where the name is part of a longer title, it stays.', 'Forget'))) return;
    try { const r = await api('/api/person/forget', { name: p.name }); toast([`Forgotten, meetings updated: ${r.meetings}`, ...(r.stands ?? [])].join(' ')); state.person = null; await refresh(true); }
    catch (err) { toast(err.message, true); }
  };
}

// ------------------------------------------------------------------ the whole
const TITLES = { meetings: ['Meetings', () => `Recordings: ${meetings.filter(inLens).length}`], people: ['People', () => `People: ${people.people.filter(personInLens).length}${people.unnamed ? `, voices without a name: ${people.unnamed}` : ''}`], ears: ['Ears', () => ''], settings: ['Settings', () => 'Settings'] };
function render() {
  renderRail();
  document.querySelectorAll('.view').forEach((s) => s.classList.toggle('on', s.id === `v-${state.view}`));
  document.querySelector('.top').style.display = state.view === 'ears' ? 'none' : ''; // the listening screen is all work
  $('kick').textContent = TITLES[state.view][0] + (state.lens === 'all' ? '' : ` · ${state.lens}`);
  $('title').textContent = TITLES[state.view][1]();
  if (state.view === 'meetings') { renderList(); renderMeeting(); }
  if (state.view === 'people') renderPeople();
  if (state.view === 'ears') renderEars();
  if (state.view === 'settings') renderSettings();
}

async function refresh(all) {
  // Wrong settings stand in place of the lists.
  const was = wrong;
  try { await api('/api/areas'); wrong = ''; }
  catch (err) {
    wrong = err.message; meetings = []; people = { people: [], unnamed: 0 }; detail = null; state.meeting = null; ear.data = null;
    render();
    if (state.view === 'settings' && was !== wrong) loadSettings();
    return status();
  }
  const [m, p, a] = await Promise.all([api('/api/meetings'), all || state.view !== 'meetings' ? api('/api/people') : null, api('/api/areas')]);
  areas = a.areas; ME = a.you;
  meetings = m; if (p) people = p;
  if (state.lens !== 'all' && !areaNames().includes(state.lens)) state.lens = 'all';
  if (!state.meeting && meetings.length) state.meeting = meetings.find((x) => x.status === 'done')?.id || meetings[0].id;
  await loadMeeting();
  // The number beside Ears is asked for only now and then, unless Ears is looked at.
  if (all || state.view === 'ears' || (refresh.since = (refresh.since || 0) + 1) > 12) { refresh.since = 0; await loadEars(); }
  if (state.view === 'settings' && was !== wrong) loadSettings();
  // Drawn again only when something changed and nobody is typing: a redraw would take the field from under the fingers.
  const seen = JSON.stringify([meetings, people, areas, detail && [detail.id, detail.status, detail.audio, detail.utterances.map((u) => u.speaker)]]);
  if (all || (seen !== refresh.seen && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName))) { refresh.seen = seen; render(); }
  else renderRail();
  status();
}

fromHash();
refresh(true).then(() => { if (state.view === 'settings') loadSettings(); }).catch((e) => toast(e.message, true));
// While the window is shown: the list and the app's state every few seconds (a meeting being recorded or transcribed).
setInterval(() => { if (document.visibilityState === 'visible') refresh(false).catch(() => {}); }, 5000);
document.addEventListener('keydown', (e) => {
  if ($('veil').classList.contains('on')) return;
  if (state.view === 'ears' && e.target.tagName !== 'INPUT') { earKey(e); return; }
  if (e.key === 'Escape' && rail.areas) { rail.areas = null; renderRec(); return; }
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName) || state.view !== 'meetings' || !detail) return;
  const k = detail.utterances.findIndex((u, i) => $('mdetail').querySelector(`.u.now[data-k="${i}"]`));
  if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); const n = Math.min(detail.utterances.length - 1, k + 1); play(n); $('mdetail').querySelector(`.u[data-k="${n}"]`)?.scrollIntoView({ block: 'center' }); }
  if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); const n = Math.max(0, k - 1); play(n); $('mdetail').querySelector(`.u[data-k="${n}"]`)?.scrollIntoView({ block: 'center' }); }
  if (e.key === ' ') { e.preventDefault(); if (audio.paused) audio.play().catch(() => {}); else audio.pause(); }
});
