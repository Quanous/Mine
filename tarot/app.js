{
const { CARDS, SUITS, face, back, rays, star } = window.TAROT;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 자리: [이름, 설명, x(카드 너비 단위), y(카드 높이 단위), 회전]
const SPREADS = [
  { id: 'one', name: '오늘의 카드', cols: 1.5, rows: 1.35, max: 260, key: 0, labels: true,
    pos: [['오늘의 메시지', '오늘 하루 마음에 새길 이야기', .75, .58]] },
  { id: 'three', name: '과거 · 현재 · 미래', cols: 3.6, rows: 1.32, max: 620, key: 2, labels: true,
    pos: [['과거', '지금을 만든 지난 흐름', .6, .58], ['현재', '지금 놓인 상황과 에너지', 1.8, .58], ['미래', '이대로 갈 때 다가올 흐름', 3, .58]] },
  { id: 'love', name: '관계', cols: 3.6, rows: 2.62, max: 560, key: 3, labels: true,
    pos: [['나의 마음', '이 관계에서 내가 품은 마음', .6, 1.2], ['상대의 마음', '상대가 품고 있는 마음', 3, 1.2], ['지금의 관계', '두 사람 사이의 현재', 1.8, .55], ['앞으로', '관계가 흘러갈 방향', 1.8, 1.88]] },
  { id: 'choice', name: '선택의 갈림길', cols: 3.6, rows: 2.62, max: 560, key: 5, labels: true,
    pos: [['현재 상황', '선택 앞에 선 지금', 1.8, 1.88], ['A를 택하면', 'A를 골랐을 때의 과정', .6, 1.88], ['A의 결과', 'A가 가져올 결말', .6, .55], ['B를 택하면', 'B를 골랐을 때의 과정', 3, 1.88], ['B의 결과', 'B가 가져올 결말', 3, .55], ['선택의 열쇠', '결정할 때 기억할 것', 1.8, .55]] },
  { id: 'celtic', name: '켈틱 크로스', cols: 5.5, rows: 4.42, max: 620, key: 9, labels: false,
    pos: [['현재', '지금 상황의 핵심', 2, 2.2], ['장애물', '앞을 가로막거나 엇갈리는 힘', 2, 2.2, 90], ['기반', '상황의 뿌리, 무의식', 2, 3.36], ['과거', '지나가고 있는 일', .55, 2.2], ['목표', '의식하는 바람, 가능한 최선', 2, 1.04], ['가까운 미래', '곧 다가올 일', 3.45, 2.2], ['나 자신', '이 일을 대하는 나의 태도', 4.9, 3.86], ['주변 환경', '주변 사람과 환경의 영향', 4.9, 2.76], ['희망과 두려움', '마음 깊이 바라거나 두려워하는 것', 4.9, 1.66], ['최종 결과', '지금 흐름이 닿을 결말', 4.9, .56]] }
];
const spread = () => SPREADS.find(s => s.id === st.spread) || SPREADS[1];

const rnd = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const shuffled = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

let st = {};
const fresh = (spreadId, q = '', rev = true) => ({
  spread: spreadId, q, rev, order: shuffled([...Array(78).keys()]), used: [], picked: [], open: [], saved: false
});

const KEY = 'tarot-history-v1';
const loadHist = () => { try { const h = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(h) ? h : []; } catch { return []; } };
const saveHist = h => { try { localStorage.setItem(KEY, JSON.stringify(h.slice(0, 20))); } catch {} };

const need = () => spread().pos.length;
const allPicked = () => st.picked.length >= need();
const allOpen = () => allPicked() && st.open.every(Boolean);

// ---------- 테이블 ----------
const table = $('table'), fan = $('fan');
function layout() {
  const S = spread();
  table.style.setProperty('--cols', S.cols);
  table.style.aspectRatio = `${S.cols} / ${S.rows * 1.65}`;
  table.style.maxWidth = S.max + 'px';
  table.innerHTML = S.pos.map((p, i) =>
    `<button type="button" class="slot${p[4] ? ' cross' : ''}" data-i="${i}" style="left:${p[2] / S.cols * 100}%;top:${p[3] / S.rows * 100}%" aria-label="${i + 1}번 ${esc(p[0])}">` +
    `<span class="card"><span class="num">${i + 1}</span><span class="inner"><span class="back"></span><span class="face"></span></span></span>` +
    (S.labels ? `<span class="lab"><b>${esc(p[0])}</b><small>${esc(p[1])}</small></span>` : '') + `</button>`).join('');
  document.querySelectorAll('#spreads input').forEach(r => { r.checked = r.value === S.id; });
}

function paintTable() {
  const S = spread();
  table.querySelectorAll('.slot').forEach((el, i) => {
    const p = st.picked[i];
    el.classList.toggle('filled', !!p);
    el.classList.toggle('open', !!st.open[i]);
    el.disabled = !p;
    const fc = el.querySelector('.face');
    if (p && fc.dataset.id !== p.join()) {
      fc.dataset.id = p.join();
      fc.innerHTML = face(p[0]);
      fc.classList.toggle('rev', !!p[1]);
    }
    const name = p && st.open[i] ? ` — ${CARDS[p[0]].ko}${p[1] ? ' 역방향' : ''}` : '';
    el.setAttribute('aria-label', `${i + 1}번 ${S.pos[i][0]}${name}`);
  });
}

// ---------- 덱(부채꼴) ----------
function buildFan() {
  fan.innerHTML = st.order.map((_, k) => `<button type="button" class="fc${st.used.includes(k) ? ' gone' : ''}" data-k="${k}" tabindex="-1" aria-label="카드 고르기"></button>`).join('');
  spreadFan();
}
function spreadFan(collapse) {
  const W = fan.clientWidth || 320;
  const w = Math.round(Math.min(80, Math.max(50, W * .085))), h = w * 1.65, R = h * 3.6;
  const A = Math.min(34, Math.asin(Math.min(.95, Math.max(.1, (W / 2 - w / 2 - 10) / R))) * 180 / Math.PI);
  fan.style.setProperty('--fw', w + 'px');
  fan.style.setProperty('--fr', R + 'px');
  fan.style.setProperty('--fh', Math.ceil(22 + h + R * (1 - Math.cos(A * Math.PI / 180)) + 10) + 'px');
  const live = [...fan.querySelectorAll('.fc:not(.gone)')], m = live.length;
  live.forEach((el, j) => {
    const a = collapse ? (rnd(9) - 4) : (m > 1 ? -A + 2 * A * j / (m - 1) : 0);
    el.style.transform = `rotate(${a}deg)` + (collapse ? ` translate(${rnd(21) - 10}px,${rnd(11) - 5}px)` : '');
  });
}
const fanRO = new ResizeObserver(() => spreadFan());
fanRO.observe(fan);

function pick(k) {
  if (allPicked() || st.used.includes(k)) return;
  st.used.push(k);
  st.picked.push([st.order[k], st.rev && rnd(2) === 1 ? 1 : 0]);
  st.open.push(false);
  const el = fan.querySelector(`[data-k="${k}"]`);
  if (el) el.classList.add('gone');
  spreadFan();
  paint();
}

let busy = false;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function shuffleAnim() {
  if (busy || allPicked()) return;
  busy = true;
  // 아직 뽑지 않은 자리의 카드만 다시 섞기
  const free = st.order.map((_, k) => k).filter(k => !st.used.includes(k));
  const ids = shuffled(free.map(k => st.order[k]));
  free.forEach((k, i) => { st.order[k] = ids[i]; });
  for (let r = 0; r < 2; r++) { spreadFan(true); await wait(380); spreadFan(); await wait(420); }
  busy = false;
  toast('카드를 섞었어요');
}
async function autoPick() {
  if (busy) return;
  busy = true;
  while (!allPicked()) {
    const free = st.order.map((_, k) => k).filter(k => !st.used.includes(k));
    pick(free[rnd(free.length)]);
    await wait(260);
  }
  busy = false;
}
function flip(i) {
  if (!st.picked[i]) return;
  if (st.open[i]) { focusItem(i); return; }
  st.open[i] = true;
  paint();
}
async function flipAll() {
  if (busy) return;
  busy = true;
  for (let i = 0; i < st.picked.length; i++) {
    if (!st.open[i]) { st.open[i] = true; paint(); await wait(180); }
  }
  busy = false;
}
function focusItem(i) {
  const li = $('list').children[i];
  if (!li) return;
  li.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  li.classList.remove('flash'); void li.offsetWidth; li.classList.add('flash');
}

// ---------- 해석 ----------
const cardLine = ([id, r]) => {
  const c = CARDS[id];
  return { c, r, kw: r ? c.down : c.up, text: r ? c.downText : c.upText };
};

function summary() {
  const S = spread(), n = st.picked.length;
  const cards = st.picked.map(cardLine);
  const maj = cards.filter(x => x.c.major).length;
  const revs = cards.filter(x => x.r).length;
  const suits = [0, 0, 0, 0];
  cards.forEach(x => { if (!x.c.major) suits[x.c.suit]++; });
  const lines = [];
  const k = cards[S.key];
  lines.push(`가장 주목할 카드는 <b>${esc(S.pos[S.key][0])}</b> 자리의 <mark>${esc(k.c.ko)}${k.r ? '(역방향)' : ''}</mark>예요. ${esc(k.kw.split(', ').slice(0, 2).join(', '))}의 기운이 흐름을 이끕니다.`);
  if (n > 1) {
    if (maj / n >= .5) lines.push(`메이저 아르카나가 ${maj}장으로 많아요. 개인의 노력을 넘어선 큰 흐름이나 전환점이 작용하고 있습니다.`);
    else if (maj === 0) lines.push('메이저 아르카나가 없어요. 운명적인 사건보다 일상의 선택과 행동이 결과를 좌우합니다.');
    const top = Math.max(...suits);
    if (top >= 2 && suits.filter(v => v === top).length === 1) lines.push(SUITS[suits.indexOf(top)].theme);
    if (st.rev && revs / n >= .5) lines.push(`역방향이 ${revs}장이에요. 흐름이 막혀 있거나 에너지가 안으로 향하고 있으니 밖보다 안을 먼저 살펴보세요.`);
    else if (st.rev && revs === 0 && n >= 3) lines.push('모든 카드가 정방향이에요. 에너지가 순조롭게 흐르고 있습니다.');
    const courts = cards.filter(x => !x.c.major && x.c.rank >= 10).length;
    if (courts >= 2) lines.push('인물 카드가 여러 장이에요. 주변 사람들의 영향이 크게 작용합니다.');
    if (cards.some(x => !x.c.major && x.c.rank === 0)) lines.push('에이스가 있어 새로운 시작의 씨앗이 보입니다.');
  } else {
    lines.push(k.c.major ? '메이저 아르카나가 나왔어요. 오늘 하루를 관통하는 큰 주제로 받아들여 보세요.' : SUITS[k.c.suit].theme.replace('두드러져요', '나왔어요'));
  }
  return lines;
}

function paintReading() {
  const S = spread();
  $('qline').innerHTML = `${esc(S.name)}${st.q ? ` · 질문: <b>${esc(st.q)}</b>` : ''}`;
  $('list').innerHTML = S.pos.map((p, i) => {
    const pk = st.picked[i], open = pk && st.open[i];
    const head = `<div class="pos"><b>${i + 1}</b>${esc(p[0])}</div>`;
    if (!open) {
      return `<li><span class="mini ${pk ? 'wait' : 'empty'}"></span><div>${head}<p class="hint">${esc(p[1])}</p>` +
        `<p class="hint">${pk ? '테이블에서 카드를 눌러 뒤집으세요.' : '아직 카드를 뽑지 않았어요.'}</p></div></li>`;
    }
    const x = cardLine(pk);
    return `<li><span class="mini${x.r ? ' rev' : ''}">${face(x.c.id)}</span><div>${head}` +
      `<h3>${esc(x.c.ko)}<span class="tag${x.r ? ' r' : ''}">${x.r ? '역방향' : '정방향'}</span></h3>` +
      `<p class="kw">${esc(x.kw)}</p><p>${esc(x.text)}</p></div></li>`;
  }).join('');
  $('sum').innerHTML = allOpen() ? `<h3>종합 풀이</h3>${summary().map(l => `<p>${l}</p>`).join('')}` : '';
}

function status() {
  const n = need(), k = st.picked.length;
  if (!allPicked()) return `${n}장 중 ${k}장을 골랐어요. 마음이 끌리는 카드를 누르세요.`;
  if (!allOpen()) return '카드를 눌러 하나씩 뒤집어 보세요.';
  return '리딩이 완성됐어요. 카드를 누르면 해석으로 이동해요.';
}

function paint() {
  paintTable();
  paintReading();
  $('status').textContent = status();
  const picking = !allPicked();
  fan.hidden = !picking;
  $('shuffle').hidden = !picking;
  $('auto').hidden = !picking;
  $('flipall').hidden = picking || allOpen();
  $('copy').hidden = !allOpen();
  $('again').hidden = st.picked.length === 0;
  if (allOpen() && !st.saved) {
    st.saved = true;
    const h = loadHist();
    h.unshift({ t: Date.now(), s: st.spread, q: st.q, c: st.picked, r: st.rev });
    saveHist(h);
    paintHistory();
  }
}

// ---------- 기록 ----------
function paintHistory() {
  const h = loadHist();
  $('clear').hidden = !h.length;
  $('history').innerHTML = h.length ? h.slice(0, 12).map((e, i) => {
    const S = SPREADS.find(s => s.id === e.s);
    if (!S || !Array.isArray(e.c)) return '';
    const d = new Date(e.t);
    const when = `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} · ${S.name}`;
    const cards = e.c.map(([id, r]) => CARDS[id] ? CARDS[id].ko + (r ? '(역)' : '') : '').join(', ');
    return `<li><button type="button" data-h="${i}"><span class="when">${esc(when)}</span><span class="hq">${esc(e.q || '질문 없이')}</span><span class="hc">${esc(cards)}</span></button></li>`;
  }).join('') : '<li class="none">아직 완성한 리딩이 없어요.</li>';
}
function openHistory(i) {
  const e = loadHist()[i];
  if (!e || !SPREADS.some(s => s.id === e.s)) return;
  st = fresh(e.s, e.q || '', e.r !== false);
  st.picked = e.c.map(x => [x[0], x[1] ? 1 : 0]);
  st.open = st.picked.map(() => true);
  st.saved = true;
  syncInputs();
  layout(); buildFan(); paint();
  table.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ---------- 복사 ----------
function readingText() {
  const S = spread(), d = new Date();
  const out = [`타로 리딩 · ${S.name} (${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()})`];
  if (st.q) out.push(`질문: ${st.q}`);
  out.push('');
  S.pos.forEach((p, i) => {
    const x = cardLine(st.picked[i]);
    out.push(`${i + 1}. ${p[0]} — ${x.c.ko} (${x.r ? '역방향' : '정방향'})`, `   ${x.kw}`, `   ${x.text}`);
  });
  const tmp = document.createElement('div');
  out.push('', '종합', ...summary().map(l => { tmp.innerHTML = l; return '- ' + tmp.textContent; }));
  return out.join('\n');
}
async function copy() {
  const text = readingText();
  try { await navigator.clipboard.writeText(text); toast('리딩을 복사했어요'); $('copybox').hidden = true; }
  catch { $('copytext').value = text; $('copybox').hidden = false; $('copytext').select(); }
}

let tt;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 1800); }

function syncInputs() { $('q').value = st.q; $('rev').checked = st.rev; }
function reset(spreadId) {
  st = fresh(spreadId || st.spread, $('q').value.trim(), $('rev').checked);
  $('copybox').hidden = true;
  layout(); buildFan(); paint();
}

// ---------- 장식 링 ----------
function ring() {
  const c = 200;
  let s = `<g fill="none" stroke="#f4ead8" stroke-width=".6"><circle cx="${c}" cy="${c}" r="190"/><circle cx="${c}" cy="${c}" r="176"/><circle cx="${c}" cy="${c}" r="120"/><circle cx="${c}" cy="${c}" r="60" stroke-dasharray="2 4"/>`;
  s += rays(c, c, 176, 190, 72).replace('<path', '<path stroke-width=".4"');
  s += rays(c, c, 120, 176, 12, 15);
  for (let i = 0; i < 12; i++) {
    const a = (i * 30) * Math.PI / 180;
    s += `<path d="${star(c + 148 * Math.cos(a), c + 148 * Math.sin(a), 6, 2, i % 3 ? 4 : 8)}"/>`;
  }
  $('ring').innerHTML = s + '</g>';
}

// ---------- 시작 ----------
function start(data) {
  document.documentElement.style.setProperty('--back', back());
  $('spreads').innerHTML = SPREADS.map(s =>
    `<input type="radio" name="sp" id="sp-${s.id}" value="${s.id}"><label for="sp-${s.id}">${esc(s.name)} <small>${s.pos.length}장</small></label>`).join('');
  ring();
  const ok = data && Array.isArray(data.order) && data.order.length === 78 && SPREADS.some(s => s.id === data.spread);
  st = ok ? { ...fresh(data.spread), ...data } : fresh('three');
  syncInputs();
  layout(); buildFan(); paint(); paintHistory();

  $('spreads').addEventListener('change', e => { if (e.target.name === 'sp') reset(e.target.value); });
  $('setup').addEventListener('submit', e => e.preventDefault());
  $('q').addEventListener('input', () => { st.q = $('q').value.trim(); paintReading(); });
  $('rev').addEventListener('change', () => { st.rev = $('rev').checked; });
  table.addEventListener('click', e => { const s = e.target.closest('.slot'); if (s) flip(+s.dataset.i); });
  fan.addEventListener('click', e => { const c = e.target.closest('.fc'); if (c && !busy) pick(+c.dataset.k); });
  $('shuffle').addEventListener('click', shuffleAnim);
  $('auto').addEventListener('click', autoPick);
  $('flipall').addEventListener('click', flipAll);
  $('copy').addEventListener('click', copy);
  $('again').addEventListener('click', () => reset());
  $('history').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (b) openHistory(+b.dataset.h); });
  let armed = false;
  $('clear').addEventListener('click', () => {
    if (!armed) { armed = true; $('clear').textContent = '정말 지울까요?'; setTimeout(() => { armed = false; $('clear').textContent = '기록 지우기'; }, 3000); return; }
    saveHist([]); armed = false; $('clear').textContent = '기록 지우기'; paintHistory(); toast('기록을 지웠어요');
  });

  window.claude?.hot?.snapshot?.(() => st);
}

const hot = window.claude?.hot;
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
