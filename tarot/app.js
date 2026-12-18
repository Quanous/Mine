{
const { CARDS, SUITS, face, back, rays, star } = window.TAROT;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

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
const wait = ms => new Promise(r => setTimeout(r, ms));

let st = {};
const fresh = (spreadId, q = '', rev = true) => ({
  spread: spreadId, q, rev, order: shuffled([...Array(78).keys()]), used: [], picked: [], open: [],
  saved: false, savedAt: 0, ai: '', follow: []
});

const KEY = 'tarot-history-v1';
const loadHist = () => { try { const h = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(h) ? h : []; } catch { return []; } };
const saveHist = h => { try { localStorage.setItem(KEY, JSON.stringify(h.slice(0, 20))); } catch {} };

const need = () => spread().pos.length;
const allPicked = () => st.picked.length >= need();
const allOpen = () => allPicked() && st.open.every(Boolean);
const tier = id => CARDS[id].major ? 'major' : CARDS[id].rank >= 10 ? 'court' : 'pip';
const TIER = { major: '메이저 아르카나', court: '코트 카드', pip: '마이너 아르카나' };
const SPARK = { major: ['#ffd98a', '#fff4d6', '#45d3c1'], court: ['#45d3c1', '#bff5ee', '#f4ead8'], pip: ['#f4ead8', '#ffffff', '#d9c6a5'] };

// ---------- 테이블 ----------
const table = $('table'), fan = $('fan');
const landing = new Set();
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
    const p = landing.has(i) ? null : st.picked[i];
    el.classList.toggle('filled', !!p);
    el.classList.toggle('open', !!(p && st.open[i]));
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
    el.dataset.a = a;
    el.style.transform = `rotate(${a}deg)` + (collapse ? ` translate(${rnd(21) - 10}px,${rnd(11) - 5}px)` : '');
  });
}
const fanRO = new ResizeObserver(() => spreadFan());
fanRO.observe(fan);

// 덱에서 테이블 자리로 날아가는 카드
function fly(from, to, cross) {
  if (calm() || !from || !to) return Promise.resolve();
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const w0 = from.offsetWidth, h0 = from.offsetHeight, s1 = to.offsetWidth / w0;
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, dx = b.left + b.width / 2 - x0, dy = b.top + b.height / 2 - y0;
  const r0 = +from.dataset.a || 0, r1 = cross ? 450 : 360;
  const d = document.createElement('div');
  d.className = 'fly';
  Object.assign(d.style, { left: x0 - w0 / 2 + 'px', top: y0 - h0 / 2 + 'px', width: w0 + 'px', height: h0 + 'px' });
  document.body.append(d);
  const anim = d.animate([
    { transform: `rotate(${r0}deg)` },
    { transform: `translate(${dx * .45}px,${dy * .45 - 70}px) rotate(${r0 + 200}deg) scale(${1 + (s1 - 1) * .5 + .15})`, offset: .55 },
    { transform: `translate(${dx}px,${dy}px) rotate(${r1}deg) scale(${s1})` }
  ], { duration: 700, easing: 'cubic-bezier(.3,.7,.2,1)' });
  return anim.finished.catch(() => {}).then(() => d.remove());
}

function pick(k) {
  if (allPicked() || st.used.includes(k)) return;
  const el = fan.querySelector(`[data-k="${k}"]`);
  const i = st.picked.length;
  st.used.push(k);
  st.picked.push([st.order[k], st.rev && rnd(2) === 1 ? 1 : 0]);
  st.open.push(false);
  landing.add(i);
  const slot = table.children[i];
  const flight = fly(el, slot, spread().pos[i][4]);
  if (el) el.classList.add('gone');
  paint();
  spreadFan();
  flight.then(() => {
    landing.delete(i);
    paintTable();
    if (allPicked() && !landing.size && !allOpen()) setTimeout(revealAll, 450);
  });
}

let busy = false;
async function shuffleAnim() {
  if (busy || allPicked()) return;
  busy = true;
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
    await wait(spread().pos.length > 6 ? 170 : 260);
  }
  busy = false;
}

// ---------- 카드 공개 연출 ----------
const ex = $('ex'), exGrid = $('exGrid'), exSolo = $('exSolo');
let run = null;
const nap = ms => new Promise(r => {
  const t = setTimeout(r, ms);
  if (run) run.wake = () => { clearTimeout(t); r(); };
});
function revealAll() {
  const idxs = st.picked.map((_, i) => i).filter(i => !st.open[i] && !landing.has(i));
  if (idxs.length) extract(idxs);
}
function burst(el, t) {
  const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const cols = SPARK[t], n = t === 'major' ? 40 : t === 'court' ? 26 : 16, reach = t === 'major' ? 260 : 170;
  const bits = [];
  const ring = document.createElement('span');
  ring.className = 'shock';
  Object.assign(ring.style, { left: cx + 'px', top: cy + 'px' });
  ring.style.setProperty('--sc', cols[0]);
  bits.push(ring);
  for (let j = 0; j < n; j++) {
    const a = Math.random() * Math.PI * 2, d = reach * (.35 + Math.random() * .75);
    const s = document.createElement('span');
    s.className = 'spark' + (j % 3 === 0 ? ' l' : '');
    s.style.left = cx + 'px'; s.style.top = cy + 'px';
    s.style.setProperty('--x', Math.cos(a) * d + 'px');
    s.style.setProperty('--y', Math.sin(a) * d + 'px');
    s.style.setProperty('--r', (a * 180 / Math.PI + 90) + 'deg');
    s.style.setProperty('--sc', cols[j % cols.length]);
    s.style.setProperty('--t', (.6 + Math.random() * .5) + 's');
    bits.push(s);
  }
  ex.append(...bits);
  setTimeout(() => bits.forEach(b => b.remove()), 1300);
}
function flash(big) {
  ex.classList.remove('flash', 'big', 'shake');
  void ex.offsetWidth;
  ex.classList.add('flash');
  if (big) ex.classList.add('big', 'shake');
}
async function solo(i) {
  const [id, r] = st.picked[i], c = CARDS[id], S = spread();
  exSolo.innerHTML = `<div class="sc"><span class="sg"></span><span class="sf${r ? ' rev' : ''}">${face(id)}</span></div>` +
    `<div class="st"><p class="sk">${TIER[tier(id)]} · ${esc(c.num)}</p><h3>${esc(c.ko)}</h3>` +
    `<p class="sp">${i + 1}번 ${esc(S.pos[i][0])}${r ? ' · 역방향' : ''}</p></div>`;
  exSolo.hidden = false;
  await nap(2300);
  exSolo.hidden = true;
}
async function extract(idxs) {
  while (busy) await wait(60);
  if (calm()) { idxs.forEach(i => { st.open[i] = true; }); paint(); return; }
  busy = true;
  const S = spread(), n = idxs.length;
  const cols = n <= 3 ? n : n === 4 ? (innerWidth < 600 ? 2 : 4) : n <= 6 ? 3 : 5;
  const rows = Math.ceil(n / cols);
  const W = innerWidth - 32 - (cols - 1) * 14, H = innerHeight - 200 - (rows - 1) * 34;
  const xw = Math.floor(Math.min(W / cols, H / rows / 1.65, n === 1 ? 240 : 190));
  exGrid.style.setProperty('--xc', cols);
  exGrid.style.setProperty('--xw', xw + 'px');
  exGrid.innerHTML = idxs.map((i, j) => {
    const [id, r] = st.picked[i];
    return `<div class="xc t-${tier(id)}" data-i="${i}" style="--d:${j * 90}ms"><span class="xg"></span>` +
      `<span class="xi"><span class="back"></span><span class="face${r ? ' rev' : ''}">${face(id)}</span></span>` +
      `<span class="xl">${xw < 100 ? i + 1 : `${i + 1} · ${esc(S.pos[i][0])}`}</span></div>`;
  }).join('');
  $('exTitle').textContent = st.q ? `“${st.q}”` : S.name;
  ex.dataset.t = 'pip';
  exSolo.hidden = true;
  $('exOk').hidden = true;
  $('exSkip').hidden = false;
  ex.hidden = false;
  document.body.classList.add('lock');
  run = { skip: false };
  await wait(30);
  ex.classList.add('on');
  await nap(500 + n * 90);

  for (const el of exGrid.children) {
    if (run.skip) break;
    const i = +el.dataset.i, t = tier(st.picked[i][0]);
    ex.dataset.t = t === 'major' ? 'major' : t === 'court' ? 'court' : 'pip';
    el.classList.add('charge');
    await nap(t === 'major' ? 1100 : t === 'court' ? 700 : 450);
    if (run.skip) break;
    el.classList.remove('charge');
    el.classList.add('open', 'pop');
    flash(t === 'major');
    burst(el, t);
    st.open[i] = true;
    paintTable();
    await nap(t === 'major' ? 650 : 380);
    if (t === 'major' && !run.skip) await solo(i);
    ex.dataset.t = 'pip';
  }
  exSolo.hidden = true;
  for (const el of exGrid.children) {
    el.classList.remove('charge');
    el.classList.add('open');
    st.open[+el.dataset.i] = true;
  }
  paint();
  $('exSkip').hidden = true;
  $('exOk').hidden = false;
  $('exOk').focus();
  await new Promise(r => { run.done = r; });
  ex.classList.remove('on');
  await wait(350);
  ex.hidden = true;
  exGrid.innerHTML = '';
  document.body.classList.remove('lock');
  run = null;
  busy = false;
  if (allOpen()) setTimeout(() => $('rh').scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
}

function focusItem(i) {
  const li = $('list').children[i];
  if (!li) return;
  li.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'center' });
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
        `<p class="hint">${pk ? '카드를 공개하면 해석이 나와요.' : '아직 카드를 뽑지 않았어요.'}</p></div></li>`;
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
  if (!allOpen()) return '카드를 누르거나 카드 공개를 눌러 확인하세요.';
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
  $('reveal').hidden = picking || allOpen();
  $('copy').hidden = !allOpen();
  $('again').hidden = st.picked.length === 0;
  if (allOpen() && !st.saved) {
    st.saved = true;
    st.savedAt = Date.now();
    const h = loadHist();
    h.unshift({ t: st.savedAt, s: st.spread, q: st.q, c: st.picked, r: st.rev });
    saveHist(h);
    paintHistory();
  }
  paintAI();
}

// ---------- Claude의 자세한 풀이 ----------
let sample = null, aiBusy = false, aiCtl = null;
const aiOut = $('aiOut');

function aiPrompt() {
  const S = spread();
  const cards = S.pos.map((p, i) => {
    const x = cardLine(st.picked[i]);
    return `${i + 1}. 자리: ${p[0]} (${p[1]})\n   카드: ${x.c.ko} / ${x.c.en} — ${x.r ? '역방향' : '정방향'}${x.c.major ? ' · 메이저 아르카나' : ` · ${SUITS[x.c.suit].ko} 수트`}\n   기본 키워드: ${x.kw}`;
  }).join('\n');
  return `당신은 따뜻하지만 솔직한 타로 리더예요. 아래 리딩을 한국어로 자세히 풀이해 주세요.

질문: ${st.q || '(특정 질문 없음. 지금 삶의 전반적인 흐름으로 읽어 주세요.)'}
배열: ${S.name}
카드:
${cards}

작성 규칙:
- 해요체로, 질문자에게 직접 말하듯 써 주세요.
- 카드마다 전통적인 상징(그림 속 인물과 사물, 숫자의 의미, 수트의 원소)을 짚고, 그 카드가 놓인 자리의 의미와 질문을 엮어 구체적으로 해석해 주세요. 역방향은 막힘, 내면화, 과잉이나 결핍 중 맞는 결로 읽어 주세요.
- 카드끼리의 관계(흐름, 대비, 반복되는 수트나 숫자, 메이저 카드의 비중)도 짚어 주세요.
- 뻔한 말 대신 실제 상황에 적용할 수 있게 써 주세요. 미래를 단정하지 말고, 건강·법률·투자는 확정적으로 조언하지 말고, 선택은 질문자의 몫임을 존중해 주세요.
- 형식: 아래 제목을 그대로 쓰고, 큰 제목 줄은 '## ', 카드별 소제목은 '### '로 시작하세요. 목록은 '- '로 시작하세요. 굵게 같은 다른 마크다운은 쓰지 마세요.

## 전체 흐름
(2~3문단)
## 카드별 풀이
### 1. 자리 이름 — 카드 이름
(카드마다 한 문단, 4~6문장)
## 카드들이 함께 말하는 것
(1~2문단)
## 조언
- (바로 실천할 수 있는 조언 3가지)
## 한 줄 메시지
(한 문장)`;
}

function md(el, text) {
  let ul = null;
  for (const raw of text.replace(/\*\*/g, '').split('\n')) {
    const t = raw.trim();
    if (!t) { ul = null; continue; }
    let m, node;
    if ((m = t.match(/^###\s+(.*)/))) node = document.createElement('h5'), node.textContent = m[1];
    else if ((m = t.match(/^#{1,2}\s+(.*)/))) node = document.createElement('h4'), node.textContent = m[1];
    else if ((m = t.match(/^[-*•]\s+(.*)/))) {
      if (!ul) { ul = document.createElement('ul'); el.append(ul); }
      const li = document.createElement('li'); li.textContent = m[1]; ul.append(li); continue;
    } else node = document.createElement('p'), node.textContent = t;
    ul = null;
    el.append(node);
  }
}
function paintAIOut(live) {
  aiOut.textContent = '';
  if (st.ai) md(aiOut, st.ai);
  st.follow.forEach(f => {
    const q = document.createElement('p'); q.className = 'fq'; q.textContent = f.q; aiOut.append(q);
    if (f.a) md(aiOut, f.a);
  });
  if (live) { const last = aiOut.lastElementChild || aiOut; (last.tagName === 'UL' ? last.lastElementChild : last)?.classList.add('typing'); }
}
function paintAI() {
  $('ai').hidden = !sample;
  if (!sample) return;
  const ready = allOpen();
  $('aiGo').disabled = !ready || aiBusy;
  $('aiGo').textContent = aiBusy ? '풀이 쓰는 중…' : st.ai ? '다시 풀이받기' : '자세한 풀이 받기';
  $('aiNote').hidden = ready && (st.ai || aiBusy);
  $('aiAsk').hidden = !st.ai || aiBusy;
  if (!aiBusy) paintAIOut(false);
}
function storeAI() {
  const h = loadHist(), e = h.find(x => x.t === st.savedAt);
  if (e) { e.ai = st.ai; e.f = st.follow; saveHist(h); }
}
function aiFail(e) {
  if (e?.code === 'not_granted') { sample = null; paintAI(); return; }
  const note = $('aiNote');
  note.hidden = false;
  note.textContent = e?.code === 'rate_limited' ? '요청이 많아요. 잠시 후 다시 시도해 주세요.' : '풀이를 받지 못했어요. 잠시 후 다시 시도해 주세요.';
}
async function askAI() {
  if (!sample || aiBusy || !allOpen()) return;
  aiBusy = true; aiCtl = new AbortController();
  const keep = st.savedAt;
  st.ai = ''; st.follow = [];
  paintAI(); aiOut.textContent = '';
  try {
    const res = await sample(aiPrompt(), { modelTier: 'default', cache: false, signal: aiCtl.signal,
      onText: ({ text }) => { if (st.savedAt !== keep) return; st.ai = text; paintAIOut(true); } });
    if (st.savedAt === keep) { st.ai = res.text; storeAI(); }
  } catch (e) { if (st.savedAt === keep && e?.name !== 'AbortError') { st.ai = e?.text || ''; aiFail(e); } }
  aiBusy = false; aiCtl = null;
  paintAI();
}
async function followUp(q) {
  if (!sample || aiBusy || !st.ai || !q) return;
  aiBusy = true; aiCtl = new AbortController();
  const keep = st.savedAt;
  const msgs = [{ role: 'user', content: aiPrompt() }, { role: 'assistant', content: st.ai }];
  st.follow.forEach(f => msgs.push({ role: 'user', content: f.q }, { role: 'assistant', content: f.a || '(답 없음)' }));
  msgs.push({ role: 'user', content: `${q}\n\n(위 리딩의 카드와 자리를 근거로, 3~6문단 안에서 해요체로 답해 주세요. 소제목이 필요하면 '### '로, 목록은 '- '로 쓰고 다른 마크다운은 쓰지 마세요.)` });
  const f = { q, a: '' };
  st.follow.push(f);
  paintAI(); paintAIOut(true);
  try {
    const res = await sample(msgs, { modelTier: 'default', cache: false, signal: aiCtl.signal,
      onText: ({ text }) => { if (st.savedAt !== keep) return; f.a = text; paintAIOut(true); } });
    if (st.savedAt === keep) { f.a = res.text; storeAI(); }
  } catch (e) { if (st.savedAt === keep && e?.name !== 'AbortError') { f.a = e?.text || ''; aiFail(e); } }
  aiBusy = false; aiCtl = null;
  paintAI();
}

// ---------- 기록 ----------
function paintHistory() {
  const h = loadHist();
  $('clear').hidden = !h.length;
  $('history').innerHTML = h.length ? h.slice(0, 12).map((e, i) => {
    const S = SPREADS.find(s => s.id === e.s);
    if (!S || !Array.isArray(e.c)) return '';
    const d = new Date(e.t);
    const when = `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} · ${S.name}${e.ai ? ' · Claude 풀이' : ''}`;
    const cards = e.c.map(([id, r]) => CARDS[id] ? CARDS[id].ko + (r ? '(역)' : '') : '').join(', ');
    return `<li><button type="button" data-h="${i}"><span class="when">${esc(when)}</span><span class="hq">${esc(e.q || '질문 없이')}</span><span class="hc">${esc(cards)}</span></button></li>`;
  }).join('') : '<li class="none">아직 완성한 리딩이 없어요.</li>';
}
function openHistory(i) {
  const e = loadHist()[i];
  if (!e || !SPREADS.some(s => s.id === e.s)) return;
  aiCtl?.abort();
  st = fresh(e.s, e.q || '', e.r !== false);
  st.picked = e.c.map(x => [x[0], x[1] ? 1 : 0]);
  st.open = st.picked.map(() => true);
  st.saved = true; st.savedAt = e.t;
  st.ai = typeof e.ai === 'string' ? e.ai : '';
  st.follow = Array.isArray(e.f) ? e.f.filter(x => x && typeof x.q === 'string').map(x => ({ q: x.q, a: String(x.a || '') })) : [];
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
  if (st.ai) out.push('', '— Claude의 자세한 풀이 —', st.ai.replace(/^#+\s*/gm, ''));
  st.follow.forEach(f => out.push('', `Q. ${f.q}`, (f.a || '').replace(/^#+\s*/gm, '')));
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
  if (run) return;
  aiCtl?.abort();
  landing.clear();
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
  if (!Array.isArray(st.follow)) st.follow = [];
  syncInputs();
  layout(); buildFan(); paint(); paintHistory();

  $('spreads').addEventListener('change', e => { if (e.target.name === 'sp') reset(e.target.value); });
  $('setup').addEventListener('submit', e => e.preventDefault());
  $('q').addEventListener('input', () => { st.q = $('q').value.trim(); paintReading(); });
  $('rev').addEventListener('change', () => { st.rev = $('rev').checked; });
  table.addEventListener('click', e => {
    const s = e.target.closest('.slot'); if (!s) return;
    const i = +s.dataset.i;
    if (!st.picked[i] || landing.has(i)) return;
    if (st.open[i]) focusItem(i); else extract([i]);
  });
  fan.addEventListener('click', e => { const c = e.target.closest('.fc'); if (c && !busy) pick(+c.dataset.k); });
  $('shuffle').addEventListener('click', shuffleAnim);
  $('auto').addEventListener('click', autoPick);
  $('reveal').addEventListener('click', revealAll);
  $('copy').addEventListener('click', copy);
  $('again').addEventListener('click', () => reset());
  $('exSkip').addEventListener('click', () => { if (run) { run.skip = true; run.wake?.(); } });
  $('exOk').addEventListener('click', () => run?.done?.());
  exSolo.addEventListener('click', () => run?.wake?.());
  addEventListener('keydown', e => {
    if (!run) return;
    if (e.key === 'Escape') { run.skip = true; run.wake?.(); run.done?.(); }
    else if (e.key === 'Enter' || e.key === ' ') { if (!exSolo.hidden) { e.preventDefault(); run.wake?.(); } }
  });
  $('aiGo').addEventListener('click', askAI);
  $('aiAsk').addEventListener('submit', e => { e.preventDefault(); const q = $('aiQ').value.trim(); if (q) { $('aiQ').value = ''; followUp(q); } });
  $('history').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (b) openHistory(+b.dataset.h); });
  let armed = false;
  $('clear').addEventListener('click', () => {
    if (!armed) { armed = true; $('clear').textContent = '정말 지울까요?'; setTimeout(() => { armed = false; $('clear').textContent = '기록 지우기'; }, 3000); return; }
    saveHist([]); armed = false; $('clear').textContent = '기록 지우기'; paintHistory(); toast('기록을 지웠어요');
  });

  window.claude?.hot?.snapshot?.(() => st);
  const use = window.claude?.use;
  if (use) Promise.resolve(use('sample')).then(s => { sample = typeof s === 'function' ? s : null; paintAI(); }).catch(() => {});
}

const hot = window.claude?.hot;
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
