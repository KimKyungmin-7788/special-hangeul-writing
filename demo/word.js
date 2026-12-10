// 낱말 쓰기(받침 없는 두 글자) 화면. 낱말 목록·통과 기준은 src/words.js, 글자 채점은 src/engine.js.
// - 십자 칸 두 개를 나란히. 획은 시작한 칸의 글자로 들어간다
// - 다 쓰면 글자마다 채점, 두 글자 평균 90점 이상이면 통과(✓). 통과하면 다음 낱말로
// - 서버에는 글자 하나씩 따로 보낸다(한글 글씨와 같은 형식이라 서버 칸을 바꾸지 않음)
import { getTemplate } from '../src/engine.js';
import { WORDS, PASS_AVG, evaluateWord } from '../src/words.js';

export function createWord(api) {
  const $ = (id) => document.getElementById(id);
  const cv = $('wordPad'), c = cv.getContext('2d'), head = $('wordHead');
  let idx = 0, cells = [[], []], drawing = null, cur = 0, pointer = null, t0 = 0, anim = null, advanceTimer = null;
  let S = 0, G = 0;
  const word = () => WORDS[idx];
  const key = () => `hw-word:${api.writer() || 'guest'}`;
  const best = () => { try { return JSON.parse(localStorage.getItem(key()) || '{}'); } catch { return {}; } };
  const saveBest = (b) => { try { localStorage.setItem(key(), JSON.stringify(b)); } catch {} };

  function fit(cellPx) {
    S = Math.max(80, Math.round(cellPx)); G = Math.round(S * 0.08);
    const W = 2 * S + G, dpr = window.devicePixelRatio || 1;
    cv.style.width = `${W}px`; cv.style.height = `${S}px`; cv.width = W * dpr; cv.height = S * dpr;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); draw();
  }
  const ox = (k) => k * (S + G);
  function path(k, pts) { c.beginPath(); pts.forEach((p, i) => { const x = ox(k) + p.x * S, y = p.y * S; i ? c.lineTo(x, y) : c.moveTo(x, y); }); }
  function draw(extra) {
    if (!S) return;
    c.clearRect(0, 0, cv.width, cv.height);
    c.lineCap = 'round'; c.lineJoin = 'round';
    [...word()].forEach((ch, k) => {
      c.fillStyle = '#fffefa'; c.fillRect(ox(k), 0, S, S);
      c.setLineDash([S * 0.02, S * 0.02]); c.strokeStyle = 'rgba(58,58,60,.18)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(ox(k) + S / 2, 0); c.lineTo(ox(k) + S / 2, S); c.moveTo(ox(k), S / 2); c.lineTo(ox(k) + S, S / 2); c.stroke(); c.setLineDash([]);
      if (api.guideOn()) { c.strokeStyle = 'rgba(58,58,60,.11)'; c.lineWidth = S * 0.075; for (const s of getTemplate(ch).strokes) { path(k, s.points); c.stroke(); } }
      c.strokeStyle = '#3a3a3c'; c.lineWidth = 2.5; c.strokeRect(ox(k) + 1.25, 1.25, S - 2.5, S - 2.5);
    });
    if (extra) extra();
    c.strokeStyle = '#3a3a3c'; c.lineWidth = Math.max(3, S * 0.035);
    cells.forEach((st, k) => { for (const s of st) if (s.length > 1) { path(k, s); c.stroke(); } });
    if (drawing && drawing.length > 1) { path(cur, drawing); c.stroke(); }
  }

  // ---------- 쓰기 ----------
  const local = (e, k) => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * (cv.clientWidth / r.width), y = (e.clientY - r.top) * (cv.clientHeight / r.height);
    return { x: (x - ox(k)) / S, y: y / S, t: Math.max(0, Math.round((e.timeStamp || performance.now()) - t0)) }; };
  cv.addEventListener('pointerdown', (e) => {
    if (anim || drawing) return;
    if (api.penOnly() && e.pointerType !== 'pen') return;
    e.preventDefault(); clearTimeout(advanceTimer); api.voiceStop();
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * (cv.clientWidth / r.width);
    cur = x < S + G / 2 ? 0 : 1; // 획은 시작한 칸의 글자로
    if (!cells[0].length && !cells[1].length) t0 = e.timeStamp || performance.now();
    pointer = e.pointerId; try { cv.setPointerCapture(e.pointerId); } catch {}
    drawing = [local(e, cur)]; api.scratch.start(); draw();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drawing || e.pointerId !== pointer) return;
    const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) { const p = local(ev, cur), l = drawing[drawing.length - 1]; api.scratch.speed(Math.hypot(p.x - l.x, p.y - l.y)); drawing.push(p); }
    draw();
  });
  const end = (e) => {
    if (!drawing || (e && e.pointerId !== pointer)) return;
    pointer = null; api.scratch.stop();
    if (drawing.length > 1) cells[cur].push(drawing);
    drawing = null; draw();
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);

  // ---------- 획순 보기: 첫 글자부터 차례로 ----------
  function demo() {
    if (anim) return;
    clear();
    const seq = [...word()].flatMap((ch, k) => getTemplate(ch).strokes.map((s) => ({ k, pts: s.points })));
    const dur = 520, gap = 200, t00 = performance.now();
    const tick = (now) => {
      let t = now - t00, i = Math.floor(t / (dur + gap));
      if (i >= seq.length) { anim = null; draw(); return; }
      const f = Math.min(1, (t - i * (dur + gap)) / dur);
      draw(() => {
        c.strokeStyle = '#3d63b8'; c.lineWidth = S * 0.05;
        for (let j = 0; j < i; j++) { path(seq[j].k, seq[j].pts); c.stroke(); }
        const p = seq[i].pts, part = p.slice(0, Math.max(2, Math.round(p.length * f)));
        path(seq[i].k, part); c.stroke();
      });
      anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  }

  // ---------- 확인 ----------
  function done() {
    if (anim) { cancelAnimationFrame(anim); anim = null; }
    if (!cells[0].length || !cells[1].length) { api.toast('두 글자를 모두 써요.'); return null; }
    const res = evaluateWord(word(), cells, { device: api.device(), motorSupport: api.motor() });
    api.showResult(res);
    res.chars.forEach((ch, k) => api.send({ char: ch, strokes: cells[k], result: res.results[k] }));
    const b = best(); b[word()] = Math.max(b[word()] || 0, res.avg); saveBest(b); api.refreshGrid();
    if (res.pass && api.autoNext()) advanceTimer = setTimeout(() => { if (idx < WORDS.length - 1) choose(idx + 1); else api.toast('낱말을 모두 마쳤어요!'); }, 1500);
    return res;
  }
  function clear() { clearTimeout(advanceTimer); cells = [[], []]; drawing = null; api.clearNote(); draw(); }
  function choose(i) { idx = i; clear(); api.toast(''); renderHead(); api.refreshGrid(); }

  // ---------- 낱말 목록·머리 ----------
  function renderItems(grid) {
    grid.replaceChildren(); grid.classList.add('word-grid');
    const b = best();
    WORDS.forEach((w, i) => {
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'cell word-cell'; btn.textContent = w;
      btn.setAttribute('aria-current', String(i === idx));
      btn.setAttribute('aria-label', `${w}${b[w] != null ? `, 최고 평균 ${b[w]}점${b[w] >= PASS_AVG ? ', 통과' : ''}` : ''}`);
      if (b[w] != null) { const s = document.createElement('span'); s.className = 'badge'; s.textContent = b[w] >= PASS_AVG ? '✓' : Math.round(b[w]); btn.append(s); }
      btn.onclick = () => choose(i);
      grid.append(btn);
    });
  }
  function renderHead() {
    head.replaceChildren();
    const t = document.createElement('span'); t.className = 'word-title'; t.textContent = word();
    const say = document.createElement('button'); say.type = 'button'; say.className = 'word-say'; say.textContent = '🔊'; say.setAttribute('aria-label', `${word()} 듣기`);
    say.onclick = () => api.say(word());
    const rule = document.createElement('span'); rule.className = 'word-rule'; rule.textContent = `두 글자 평균 ${PASS_AVG}점이면 통과`;
    head.append(t, say, rule);
  }
  const progressText = () => { const b = best(); return `${WORDS.filter((w) => (b[w] || 0) >= PASS_AVG).length}/${WORDS.length}`; };

  return { fit, draw, demo, done, clear, choose, renderItems, renderHead, progressText, get word() { return word(); } };
}
