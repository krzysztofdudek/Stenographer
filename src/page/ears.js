// Ears: one queue of questions about voices, one key an answer. What is asked, and what an answer did, the server says.
const ear = { data: null, id: '', played: '', sample: 0, no: false, adding: false, typed: '', busy: false, timer: null, names: [], asked: 0, again: true };
const REASONS = { little: 'spoke too little', guest: 'guests', 'not sure': 'not sure', several: 'several people', 'not speech': 'not speech', 'no sample': 'no sample to play' };
const plain = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0142/g, 'l');
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// A person keeps the letter for good (kept in this window): the first free one of the first name, then of the surname.
let letters = {};
try { letters = JSON.parse(localStorage.getItem('ear-letters') || '{}'); } catch { /* the window remembers nothing */ }
function assignLetters() {
  for (const n of Object.keys(letters)) if (!ear.names.includes(n)) delete letters[n];
  const used = new Set(Object.values(letters));
  for (const n of ear.names) {
    if (letters[n]) continue;
    const parts = plain(n).split(/\s+/).map((p) => p.replace(/[^a-z]/g, ''));
    const l = [...parts.map((p) => p[0]), ...parts.join(''), ...'abcdefghijklmnopqrstuvwxyz'].find((c) => c && !used.has(c));
    if (l) { letters[n] = l; used.add(l); }
  }
  try { localStorage.setItem('ear-letters', JSON.stringify(letters)); } catch { /* as above */ }
}

const question = () => ear.data?.question ?? null;

function take(data) {
  ear.data = data; ear.names = data.people; assignLetters();
  const q = data.question;
  const id = q ? `${q.key}|${q.asks}` : '';
  if (id !== ear.id) { ear.id = id; ear.sample = 0; ear.no = false; ear.adding = false; ear.typed = ''; ear.played = ''; audio.pause(); }
  renderEars();
  renderRail();
  if (state.view === 'ears' && q && ear.played !== id && q.samples.length) { ear.played = id; playEar(); }
  clearTimeout(ear.timer);
  // While the meetings are read or written, the numbers are still to come.
  if (data.looking || data.writing) ear.timer = setTimeout(loadEars, 1000);
}

async function loadEars() {
  if (wrong) return renderEars();
  if (ear.busy) return;
  const asked = ++ear.asked;
  try {
    const data = await api('/api/ears');
    // An answer sent meanwhile has the newer state.
    if (asked !== ear.asked) return;
    ear.again = true;
    take(data);
  } catch (err) {
    toast(err.message, true);
    // What a pass could not do is told once; the next look has the state.
    if (!ear.again) return;
    ear.again = false;
    clearTimeout(ear.timer);
    ear.timer = setTimeout(loadEars, 1000);
  }
}

async function send(path, body) {
  if (ear.busy) return;
  ear.busy = true; ear.asked++; audio.pause();
  let failed = false;
  try { take(await api(path, body)); }
  catch (err) { toast(err.message, true); failed = true; }
  ear.busy = false;
  if (failed) await loadEars();
}

function answerEar(label) {
  const q = question();
  if (q) return send('/api/answer', { key: q.key, asks: q.asks, guess: q.guess, label });
}
function undoEar() {
  const at = ear.data?.said?.at;
  if (at) return send('/api/undo', { at });
}

function playEar() {
  const s = question()?.samples[ear.sample];
  if (!s) return;
  audio.src = `/api/audio?key=${encodeURIComponent(s.key)}`;
  audio.play().then(() => $('ear-play')?.classList.remove('blocked')).catch(() => $('ear-play')?.classList.add('blocked'));
}
function replayEar() {
  if (audio.error || !audio.src || !audio.src.includes('/api/audio')) return playEar();
  audio.currentTime = 0;
  audio.play().then(() => $('ear-play')?.classList.remove('blocked')).catch(() => $('ear-play')?.classList.add('blocked'));
}
function otherSample() {
  const n = question()?.samples.length || 0;
  if (n < 2) return;
  ear.sample = (ear.sample + 1) % n; renderEars(); playEar();
}
function setNo(no) { ear.no = no; ear.adding = false; renderEars(); }
function addEar() { ear.adding = true; ear.typed = ''; renderEars(); $('ear-new')?.focus(); }

/** The keys of the question on the screen, beside the letters. */
function answersOf(q) {
  const one = q.suggest[0]?.name;
  if (ear.no) return { main: [], rest: [['3', 'Nobody I will meet again', '?guest'], ['0', 'Not sure', '?unknown']] };
  const cannot = [['4', 'Several people', '?several'], ['5', 'Not speech', '?noise'], ['0', 'Not sure', '?dont-know']];
  if (q.asks === 'check') return { main: [['1', `Yes, ${q.guess}`, q.guess], ['2', 'No, someone else', null]], rest: cannot };
  if (q.asks === 'too') return { main: [['1', `Yes, ${q.other}`, q.other], ['2', `No, it stays ${q.guess}`, q.guess]], rest: [['0', 'Not sure', q.guess]] };
  return { main: one ? [['1', `Yes, ${one}${q.fit ? ` · ${q.fit}` : ''}`, one]] : [], rest: [['3', 'Nobody I will meet again', '?guest'], ...cannot] };
}

function press(key) {
  const q = question();
  if (!q) return false;
  const all = answersOf(q);
  const found = [...all.main, ...all.rest].find(([k]) => k === key);
  if (!found) return false;
  if (found[2] === null) setNo(true); else answerEar(found[2]);
  return true;
}

const found = (typed) => { const t = plain(typed.trim()); return t ? ear.names.filter((n) => plain(n).includes(t)).slice(0, 6) : []; };
function drawMatches() {
  const box = $('ear-matches');
  if (!box) return;
  const typed = ear.typed.trim(), matches = found(typed);
  box.innerHTML = matches.map((n, i) => `<button data-p="${esc(n)}" class="${i === 0 ? 'first' : ''}">${esc(n)}</button>`).join('')
    + (typed && !matches.some((n) => plain(n) === plain(typed)) ? `<span class="muted">${matches.length ? '' : 'Enter: '}new person “${esc(typed)}”</span>` : '');
  box.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => answerEar(b.dataset.p)));
}

function numbers() {
  const { lines, checks, looking } = ear.data;
  if (looking) return '';
  const stat = (name, value, more) => `<div><div class="k">${name}</div><div class="v">${value}${more ? `<small>${more}</small>` : ''}</div></div>`;
  return stat('Lines of others that carry a name', lines.all ? `${Math.floor((100 * lines.named) / lines.all)}%` : 'no lines yet', lines.all ? `(${lines.named} of ${lines.all})` : '')
    + stat('Names given by itself, checked at random', checks.told ? `${checks.right} of ${checks.told} right` : 'none checked yet', '');
}

function emptyCard() {
  const { left, lines } = ear.data;
  if (!lines.all) return '<div class="card ear-done"><div class="big">Nothing to ask yet.</div></div>';
  const nameless = left.reduce((sum, one) => sum + one.lines, 0);
  const why = [...left].sort((a, b) => b.lines - a.lines).map((one) => `${one.lines} ${one.why === 'guest' && one.lines === 1 ? 'guest' : REASONS[one.why]}`).join(' · ');
  return `<div class="card ear-done"><div class="big">Nothing worth asking</div>${nameless
    ? `<p class="muted">What is left would hardly move the numbers. ${count(nameless, 'line')} ${nameless === 1 ? 'has' : 'have'} no name:</p><p>${why}</p><p class="muted">You can name them in their meeting.</p>` : ''}</div>`;
}

function questionCard() {
  const q = question();
  const sample = q.samples[ear.sample];
  const title = ear.no ? `Not <b>${esc(q.guess)}</b>. Who is it?` : q.asks === 'check' ? `Is this <b>${esc(q.guess)}</b>?`
    : q.asks === 'too' ? `You named this voice ${esc(q.guess)}. Is it <b>${esc(q.other)}</b> too?` : 'Who is this?';
  const line = (u) => `<div class="ctx"><b>${esc(u.speaker)}:</b> <span class="${u.unclear ? 'unclear' : ''}">${esc(u.text)}</span></div>`;
  const { main, rest } = answersOf(q);
  const pick = (n, cls) => `<button class="pick ${cls}" data-p="${esc(n)}" title="${esc(n)}"><kbd>${esc(letters[n] || '·')}</kbd> <span class="nm">${esc(n)}</span></button>`;
  const taken = new Set([...main.map((one) => one[2]), ...(ear.no || q.asks === 'check' ? [q.guess] : [])]);
  const closest = q.suggest.map((s) => s.name).filter((n) => !taken.has(n));
  const others = ear.names.filter((n) => !taken.has(n) && !closest.includes(n)).sort((a, b) => (q.here.includes(b) - q.here.includes(a)) || a.localeCompare(b));
  return `<div class="ear card lit">
    <div class="ear-left">
      <div class="ear-top"><div class="ear-q">${title}</div><div class="meta">${esc(q.title)} · ${day(q.started)}${sample ? ` · ${sample.seconds} s` : ''}</div></div>
      <div class="ear-why">${esc(q.why)}</div>
      ${sample ? `<div class="ear-player"><button class="play" id="ear-play" title="Play"><svg viewBox="0 0 10 10"><path d="M2 1l7 4-7 4z"/></svg></button><div class="bar"><i id="ear-pos"></i></div></div>
      <div class="ear-text">${ear.sample ? '' : q.before.map(line).join('')}<div class="now">${esc(sample.text)}</div>${ear.sample ? '' : q.after.map(line).join('')}</div>
      <div class="ear-keys"><button class="btn" id="ear-again"><kbd>Space</kbd> Again</button>${q.samples.length > 1 ? `<button class="btn" id="ear-tab"><kbd>Tab</kbd> Another sample</button><span class="meta">${ear.sample + 1} of ${q.samples.length}</span>` : ''}</div>`
    : `<p class="ear-gone">There is no sample to play. Look in “${esc(q.title)}”, ${day(q.started)}.</p>`}
    </div>
    <div class="ear-right">
      ${main.length ? `<div class="answers">${main.map(([k, text], at) => `<button class="pick ${at === 0 ? 'first' : ''}" data-k="${k}"><kbd>${k}</kbd> <span class="nm">${esc(text)}</span></button>`).join('')}</div>` : ''}
      ${closest.length ? `<h2>Closest</h2><div class="picks">${closest.map((n) => pick(n, '')).join('')}</div>` : ''}
      ${others.length ? `<h2 style="margin-top:14px">Everyone</h2><div class="picks">${others.map((n) => pick(n, q.here.includes(n) ? 'here' : '')).join('')}</div>` : ''}
      ${ear.adding ? '<div class="ear-add"><input id="ear-new" placeholder="Name" title="Name" autocomplete="off" spellcheck="false"><div id="ear-matches"></div></div>' : '<button class="pick add" id="ear-add"><kbd>/</kbd> <span class="nm">Find or add a person…</span></button>'}
      <div class="kinds">${rest.map(([k, text]) => `<button data-k="${k}"><kbd>${k}</kbd> ${text}</button>`).join('')}${ear.no ? '<button id="ear-back"><kbd>←</kbd> Back</button>' : ''}</div>
    </div></div>`;
}

function renderEars() {
  const data = ear.data;
  const numbersBox = $('ear-numbers'), saidBox = $('ear-said'), main = $('ear-main');
  if (wrong || !data) {
    put(numbersBox, ''); put(saidBox, '');
    put(main, wrong ? `<div class="empty">${esc(wrong)}</div>` : '');
    return;
  }
  put(numbersBox, numbers());
  const said = data.said;
  if (put(saidBox, said ? `<div class="ear-said"><span>✓ ${esc(said.text)}</span>${said.at ? '<button class="btn" id="ear-undo"><kbd>←</kbd> Undo</button>' : ''}</div>` : '') && $('ear-undo')) $('ear-undo').onclick = undoEar;
  const html = data.looking ? `<div class="card ear-done"><div class="big">Looking through the meetings: ${data.looking.read} of ${data.looking.all}.</div></div>`
    : data.question ? questionCard() : emptyCard();
  if (!put(main, html) || !data.question) return;
  main.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => answerEar(b.dataset.p)));
  main.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => press(b.dataset.k)));
  if ($('ear-play')) $('ear-play').onclick = replayEar;
  if ($('ear-again')) $('ear-again').onclick = replayEar;
  if ($('ear-tab')) $('ear-tab').onclick = otherSample;
  if ($('ear-back')) $('ear-back').onclick = () => setNo(false);
  if ($('ear-add')) $('ear-add').onclick = addEar;
  const input = $('ear-new');
  if (!input) return;
  input.value = ear.typed; input.onclick = () => input.focus(); drawMatches(); input.focus();
  input.oninput = () => { ear.typed = input.value; drawMatches(); };
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Tab') return e.preventDefault();
    if (e.key === 'Escape') { ear.adding = false; renderEars(); return; }
    if (e.key !== 'Enter') return;
    const typed = input.value.trim();
    if (!typed) return;
    if (typed.startsWith('?') || UNNAMED.test(typed)) return toast('That is not a name.', true);
    const matches = found(typed);
    answerEar(matches.find((n) => plain(n) === plain(typed)) || matches[0] || typed);
  };
}

function earKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.key === 'ArrowLeft') { e.preventDefault(); if (ear.no) setNo(false); else undoEar(); return; }
  if (!question()) return;
  if (k === ' ') { e.preventDefault(); replayEar(); return; }
  if (e.key === 'Tab') { e.preventDefault(); otherSample(); return; }
  if (e.key === 'Escape') { if (ear.no) setNo(false); return; }
  if (k === '/') { e.preventDefault(); addEar(); return; }
  if (press(k)) return;
  const name = Object.keys(letters).find((n) => letters[n] === k);
  if (name && !((ear.no || question().asks === 'check') && name === question().guess)) answerEar(name);
}

audio.addEventListener('timeupdate', () => { const p = $('ear-pos'); if (p && audio.duration) p.style.width = `${(100 * audio.currentTime) / audio.duration}%`; });
