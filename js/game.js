import { MATERIALS, CELL, PLOT, startingStock } from './materials.js';
import * as sim from './sim.js';
import { QUIZ } from './quiz.js';
import { createSite, iconURL } from './scene.js';

const SAVE = 'skyscraper-challenge-v2';
const QUIZ_BONUS = 5;
const TOOLS = [...Object.keys(MATERIALS), 'erase'];
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// `owned` is everything you have bought or started with. Blocks in the tower are borrowed from it,
// so taking the tower down, or watching it fall, always gives the materials back.
const fresh = () => ({
  tower: {}, owned: startingStock(), tokens: 0, recordRows: 0, recordTower: null,
  history: [], quizUsed: [], won: false, quizDue: false,
});

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE));
    return saved?.tower && saved.owned ? { ...fresh(), ...saved } : fresh();
  } catch {
    return fresh();
  }
}

let state = load();
let tool = 'concrete';
let busy = false;
let results = [];
let message = '';
let cursor = null; // keyboard cursor {x, z}

const site = createSite($('view'));
const canvas = site.canvas;

function save() {
  try {
    localStorage.setItem(SAVE, JSON.stringify(state));
  } catch {
    // Thumbnails are the big part; drop the oldest ones and try once more.
    state.history.slice(0, -10).forEach((h) => delete h.thumb);
    try { localStorage.setItem(SAVE, JSON.stringify(state)); } catch { message = 'Could not save: browser storage is full or blocked.'; }
  }
}

function left() {
  const out = { ...state.owned };
  for (const m of Object.values(state.tower)) out[m]--;
  return out;
}

// ---------- building ----------
function place([x, y, z]) {
  if (busy) return;
  if (!sim.inPlot(x, y, z)) return say('Build inside the striped site boundary.');
  if (!sim.canPlace(state.tower, x, y, z)) return;
  if (left()[tool] <= 0) return say(`No ${MATERIALS[tool].name} left. Take something down or buy more in the shop.`);
  state.tower[sim.key(x, y, z)] = tool;
  changed();
}

function remove(k) {
  if (busy || !k || !state.tower[k]) return;
  const rest = { ...state.tower };
  delete rest[k];
  state.tower = sim.connected(rest);
  changed();
}

function changed() {
  state.won = false;
  message = '';
  results = [];
  save();
  update();
}

const say = (text) => { message = text; update(); };

// ---------- testing ----------
const similarity = () =>
  sim.closest(state.tower, state.history.map((h) => ({ print: sim.fingerprint(h.tower) })));

async function test() {
  if (busy || !Object.keys(state.tower).length || similarity().score >= sim.SIMILAR) return;
  const tested = { ...state.tower };
  const height = sim.stats(tested).height;
  const run = sim.runTest(tested);
  busy = true;
  results = [];
  state.won = false;
  site.showPreview(null);
  const thumb = site.snapshot();
  update();

  // Decide the outcome and save before animating, so reloading mid-storm can't undo a failure.
  const rows = height / CELL;
  const earned = sim.reward(run.survived, run.passedAll, rows, state.recordRows);
  const newRecord = run.passedAll && rows > state.recordRows;
  const broke = run.passedAll ? null : run.steps.at(-1).hazard.name;
  state.history.push({ tower: tested, height, broke, thumb });
  state.tower = run.after;
  state.tokens += earned;
  state.won = state.quizDue = run.passedAll;
  if (newRecord) Object.assign(state, { recordRows: rows, recordTower: tested });
  save();

  for (const step of run.steps) {
    $('banner').textContent = step.hazard.name;
    site.sync(step.before);
    await site.play(step, 3200);
    results.push(step);
    renderResults();
  }
  busy = false;
  message = run.passedAll
    ? `🎉 Survived all 5 at ${height} m! +${earned} tokens${newRecord ? ' — NEW RECORD' : ''}`
    : `💥 ${broke} brought down ${run.steps.at(-1).lost.length} block(s). +${earned} token(s). Fallen materials are back in your stock.`;
  update();
}

// ---------- shop and quiz ----------
function openShop() {
  renderShop();
  $('shop').showModal();
}

function renderShop() {
  $('shop-tokens').textContent = state.tokens;
  $('wares').replaceChildren(...Object.entries(MATERIALS).map(([id, m]) => {
    const buy = el('button', { className: 'primary', textContent: `Buy · ${m.price} 🪙`, disabled: state.tokens < m.price });
    buy.dataset.id = id;
    buy.setAttribute('aria-label', `Buy 1 ${m.name} for ${m.price} tokens`);
    buy.onclick = () => {
      if (state.tokens < m.price) return;
      state.tokens -= m.price;
      state.owned[id]++;
      save();
      update();
      renderShop();
      $('wares').querySelector(`[data-id="${id}"]`).focus();
    };
    return el('div', { className: 'ware' }, el('img', { src: iconURL(id), alt: '' }),
      el('div', {}, el('b', { textContent: `${m.name}` }), ` · you have ${state.owned[id]}`, el('br'),
        el('small', { textContent: m.info })), buy);
  }));
}

function openQuiz() {
  let unused = QUIZ.map((_, i) => i).filter((i) => !state.quizUsed.includes(i));
  if (!unused.length) { state.quizUsed = []; unused = QUIZ.map((_, i) => i); }
  const index = unused[Math.floor(Math.random() * unused.length)];
  const item = QUIZ[index];
  // Used up as soon as it is shown, so closing and reopening can't retry it.
  state.quizUsed.push(index);
  state.quizDue = false;
  save();
  $('quiz-q').textContent = item.q;
  $('quiz-why').textContent = '';
  $('quiz-next').hidden = true;
  const buttons = item.options.map((text) => el('button', { textContent: text }));
  buttons.forEach((button, i) => (button.onclick = () => {
    buttons.forEach((b) => (b.disabled = true));
    buttons[item.answer].className = 'right';
    const correct = i === item.answer;
    if (!correct) button.className = 'wrong';
    else { state.tokens += QUIZ_BONUS; save(); update(); }
    $('quiz-why').textContent = `${correct ? `✅ Correct! +${QUIZ_BONUS} tokens.` : '❌ Not quite.'} ${item.why}`;
    $('quiz-next').hidden = false;
    $('quiz-next').focus();
  }));
  $('quiz-options').replaceChildren(...buttons);
  $('quiz').showModal();
}

// ---------- screen ----------
function renderHotbar() {
  const stock = left();
  $('hotbar').replaceChildren(...TOOLS.map((id, i) => {
    const m = MATERIALS[id];
    const slot = el('button', { className: `slot${id !== 'erase' && stock[id] <= 0 ? ' empty' : ''}`, title: m ? `${m.name}: ${m.info}` : 'Remove blocks' },
      el('span', { className: 'key', textContent: i + 1 }),
      id === 'erase' ? el('span', { className: 'erase', textContent: '⛏️' }) : el('img', { src: iconURL(id), alt: '' }),
      id === 'erase' ? '' : el('span', { className: 'count', textContent: stock[id] }),
      m ? m.name.replace(' curtain', '').replace(' (CLT)', '').replace('Reinforced', 'Reinf.') : 'Remove');
    slot.setAttribute('aria-pressed', id === tool);
    slot.setAttribute('aria-label', m ? `${m.name}, ${stock[id]} left` : 'Remove tool');
    slot.onclick = () => pickTool(id);
    return slot;
  }));
  const m = MATERIALS[tool];
  $('info').textContent = m ? `${m.name} — ${m.info} (Shop: ${m.price} 🪙)` : 'Click a block to take it down. It goes back into your stock.';
}

function pickTool(id) {
  tool = id;
  update();
}

function renderResults() {
  $('results').replaceChildren(...results.map((step) => {
    const card = el('div', { className: 'result' },
      el('h3', { textContent: `${step.passed ? '✅' : '❌'} ${step.hazard.name}` }),
      el('p', { textContent: step.tip }),
      el('p', { className: 'maths', textContent: step.numbers }));
    card.style.borderColor = step.hazard.colour;
    return card;
  }));
}

function renderHistory() {
  $('history').replaceChildren(...state.history.map((h, i) =>
    el('li', {}, h.thumb ? el('img', { src: h.thumb, alt: `Design ${i + 1}` }) : '',
      el('span', { textContent: `#${i + 1} · ${h.height} m · ${h.broke ? `❌ ${h.broke.split(' ')[0]}` : '✅ survived'}` }))).reverse());
}

function update() {
  const s = sim.stats(state.tower);
  $('record').textContent = `${state.recordRows * CELL} m`;
  $('tokens').textContent = state.tokens;
  $('height').textContent = `${s.height} m`;
  renderHotbar();
  const lines = [
    ['Height', `${s.height} m (${s.rows} floors)`], ['Blocks', Object.keys(state.tower).length],
    ['Mass', `${Math.round(s.mass / 1000).toLocaleString('en-US')} t`], ['Centre of mass', `${s.com.toFixed(1)} m up`],
    ['Base width', `${s.baseWidth} m`], ['Slenderness', `${s.slenderness.toFixed(1)} : 1`],
    ['Braced floors', `${s.bracedRows} of ${s.rows}`], ['Sway period', `${s.period.toFixed(2)} s`],
  ];
  $('stats').replaceChildren(...lines.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]));

  const near = similarity();
  const blocked = near.score >= sim.SIMILAR;
  $('similarity').className = blocked ? 'blocked' : '';
  $('similarity').textContent = !state.history.length ? 'Similarity: no tested designs yet.'
    : blocked ? `Too similar to design #${near.index + 1} (${Math.floor(near.score * 100)}%). Change at least ${near.changes} block(s).`
    : `Closest tested design: ${Math.floor(near.score * 100)}% (must be under 90%).`;
  $('test').disabled = busy || blocked || !s.rows;
  $('after').hidden = busy || !state.won;
  $('clear').disabled = busy || !s.rows;
  $('reset').disabled = busy;
  if (busy) return;
  $('banner').textContent = message;
  renderResults();
  renderHistory();
  site.setRecord(state.recordTower);
  site.sync(state.tower, new Set(sim.overloaded(state.tower)));
  if (cursor) showCursor();
}

// ---------- mouse and touch ----------
const removing = (e) => tool === 'erase' || e.shiftKey;
function hover(e) {
  if (busy) return site.showPreview(null);
  const hit = site.pick(e.clientX, e.clientY);
  if (!hit) return site.showPreview(null);
  if (removing(e)) return site.showPreview(hit.remove, '#ff3b30');
  const ok = sim.canPlace(state.tower, ...hit.place) && left()[tool] > 0;
  site.showPreview(sim.inPlot(...hit.place) ? hit.place : null, ok ? MATERIALS[tool].color : '#ff3b30');
}

let down = null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, button: e.button }; cursor = null; });
canvas.addEventListener('pointermove', (e) => !e.buttons && hover(e));
canvas.addEventListener('pointerleave', () => site.showPreview(null));
canvas.addEventListener('pointerup', (e) => {
  // A drag moves the camera; only a still click builds.
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return (down = null);
  const button = down.button;
  down = null;
  const hit = site.pick(e.clientX, e.clientY);
  if (!hit) return;
  if (button === 2 || (button === 0 && removing(e))) remove(hit.remove);
  else if (button === 0) place(hit.place);
  hover(e);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- keyboard ----------
const columnTop = (x, z) => {
  let y = 0;
  while (state.tower[sim.key(x, y, z)]) y++;
  return y;
};
function showCursor() {
  const y = columnTop(cursor.x, cursor.z);
  site.showPreview([cursor.x, Math.min(y, 39), cursor.z], tool === 'erase' ? '#ff3b30' : MATERIALS[tool].color);
}
canvas.addEventListener('keydown', (e) => {
  if (busy) return;
  const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!move && !['Enter', ' ', 'Delete', 'Backspace'].includes(e.key)) return;
  e.preventDefault();
  cursor ||= { x: PLOT / 2, z: PLOT / 2 };
  if (move) cursor = { x: Math.max(0, Math.min(PLOT - 1, cursor.x + move[0])), z: Math.max(0, Math.min(PLOT - 1, cursor.z + move[1])) };
  const y = columnTop(cursor.x, cursor.z);
  if (e.key === 'Enter' || e.key === ' ') tool === 'erase' ? remove(sim.key(cursor.x, y - 1, cursor.z)) : place([cursor.x, y, cursor.z]);
  if (e.key === 'Delete' || e.key === 'Backspace') remove(sim.key(cursor.x, y - 1, cursor.z));
  showCursor();
});
window.addEventListener('keydown', (e) => {
  const n = Number(e.key);
  if (n >= 1 && n <= TOOLS.length && !document.querySelector('dialog[open]') && !e.metaKey && !e.ctrlKey) pickTool(TOOLS[n - 1]);
});

// ---------- buttons ----------
$('test').onclick = test;
$('shop-btn').onclick = () => (state.quizDue ? openQuiz() : openShop());
$('quiz-next').onclick = () => { $('quiz').close(); openShop(); };
$('edit-btn').onclick = () => { state.won = false; save(); say('✏️ Edit away! Change at least 10% before the next test.'); canvas.focus(); };
$('clear').onclick = () => { state.tower = {}; changed(); say('↩️ Tower taken down. All materials are back in your stock.'); };
$('reset').onclick = () => {
  if (!confirm('Erase your record, tokens, shop purchases and history and start again?')) return;
  state = fresh();
  changed();
};
$('recenter').onclick = () => site.recenter(sim.stats(state.tower).height / CELL);
$('panel-toggle').onclick = () => {
  const closed = $('panel').classList.toggle('closed');
  $('panel-toggle').setAttribute('aria-expanded', !closed);
};
if (matchMedia('(max-width: 1000px)').matches) $('panel-toggle').click();

update();
site.recenter(sim.stats(state.tower).height / CELL);
