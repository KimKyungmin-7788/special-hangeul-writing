// <hangul-writer> — 어느 앱에나 붙이는 한글 쓰기 칸 부품.
// 채점은 engine.js가 하고, 이 부품은 쓰기·안내선·획순 애니메이션·자동 제출·캐러셀·크기 조절을 맡는다.
// 결과는 이벤트로 내보내므로 칭찬·보상·저장은 앱이 정한다.
//
// 쓰는 법:
//   <script type="module" src="src/hangul-writer.js"></script>
//   <hangul-writer char="ㄱ" auto-submit="3" carousel resizable></hangul-writer>
//
// 속성
//   char          쓸 글자(예: ㄱ, ㅏ). 바꾸면 칸이 비워진다.
//   device        finger(기본) | pen | board — 채점 허용 폭
//   auto-submit   펜을 뗀 뒤 자동 제출까지 초(기본 3, 0이면 끔)
//   size          쓰기 칸 크기(px, 기본 420). 칸은 부품 폭보다 커지지 않는다.
//   pen-only      있으면 펜슬 입력만 받는다(손바닥 터치 무시)
//   guided        있으면 획순 지키기: 순서·방향이 틀린 획은 바로 지운다
//   hide-guide    있으면 안내선(정답 획)을 숨긴다
//   resizable     있으면 오른쪽 아래 손잡이로 칸 크기를 끌어서 조절
//   carousel      있으면 제출한 글씨가 아래 캐러셀에 쌓이고, 눌러서 불러온다
//   muted         있으면 서걱 소리를 끈다
//
// 이벤트(모두 bubbles·composed)
//   hw-submit  { char, result, feedback, attempt }   채점이 끝났을 때(자동·직접)
//   hw-stroke  { char, index }                        획 하나를 받아들였을 때
//   hw-reject  { char, expected, reason }             획순 지키기에서 획을 지웠을 때(reason: order | direction)
//   hw-load    { attempt }                            캐러셀에서 글씨를 불러왔을 때
//   hw-resize  { size }                               손잡이로 크기를 바꾼 뒤
//
// 메서드: submit(), clear(), animate(), load(id), setStrokes(strokes)
// 속성(읽기): attempts, strokes, viewing
//
// 디자인 변수(앱에서 hangul-writer { --hw-ink: ... } 처럼 바꾼다)
//   --hw-paper --hw-ink --hw-line --hw-guide --hw-accent --hw-muted --hw-warn
//   --hw-good --hw-bad --hw-radius --hw-font

import { evaluate, checkStroke, getTemplate } from './engine.js';
import { feedbackKo } from './feedback-ko.js';

const PAD_MIN = 200, PAD_STEP = 20, AUTO_R = 15, AUTO_C = 2 * Math.PI * AUTO_R;
const GRADE_VAR = { S: '--hw-good', A: '--hw-good', B: '--hw-accent', C: '--hw-warn', F: '--hw-bad' };

const STYLE = `
:host { display: block; font-family: var(--hw-font, system-ui, -apple-system, "Apple SD Gothic Neo", sans-serif); color: var(--hw-ink, #1d2433);
  --_paper: var(--hw-paper, #fff); --_ink: var(--hw-ink, #1d2433); --_line: var(--hw-line, #e3e1da); --_accent: var(--hw-accent, #3b5bdb);
  --_muted: var(--hw-muted, #6b7280); --_warn: var(--hw-warn, #e8590c); --_radius: var(--hw-radius, 14px); }
.wrap { display: flex; flex-direction: column; align-items: center; gap: 10px; }
.pad-wrap { position: relative; width: min(100%, var(--_size, 420px)); }
canvas.pad { display: block; width: 100%; aspect-ratio: 1; background: var(--_paper); border: 1px solid var(--_line); border-radius: var(--_radius);
  touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
canvas.pad.shake { animation: shake .3s; }
@keyframes shake { 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); } }
.resize { position: absolute; right: -14px; bottom: -14px; width: 40px; height: 40px; border-radius: 50%; touch-action: none; cursor: nwse-resize;
  display: flex; align-items: center; justify-content: center; background: var(--_paper); border: 1px solid var(--_line); box-shadow: 0 1px 3px rgba(0,0,0,.12); }
.resize::before { content: ""; width: 14px; height: 14px; border-right: 3px solid var(--_muted); border-bottom: 3px solid var(--_muted); border-radius: 0 0 3px 0; }
.resize:focus-visible { outline: 3px solid var(--_accent); outline-offset: 2px; }
:host(:not([resizable])) .resize { display: none; }
.size-label { position: absolute; right: 32px; bottom: -12px; font-size: 12px; color: var(--_muted); background: var(--_paper); padding: 2px 6px; border-radius: 6px; opacity: 0; transition: opacity .2s; pointer-events: none; }
.pad-wrap.resizing .size-label { opacity: 1; }
.timer { position: absolute; top: 10px; right: 10px; width: 46px; height: 46px; pointer-events: none; opacity: 0; transition: opacity .15s; }
.timer.running { opacity: 1; }
.timer circle { fill: none; stroke-width: 3.5; }
.timer .track { stroke: var(--_line); fill: var(--_paper); }
.timer .ring { stroke: var(--_accent); stroke-linecap: round; stroke-dasharray: ${AUTO_C.toFixed(2)}; transform: rotate(-90deg); transform-origin: 18px 18px; }
.timer text { font-size: 13px; font-weight: 700; fill: var(--_ink); text-anchor: middle; dominant-baseline: central; }
.toast { min-height: 22px; font-size: 15px; color: var(--_warn); font-weight: 600; text-align: center; }
.carousel-wrap { width: 100%; }
:host(:not([carousel])) .carousel-wrap { display: none; }
.carousel { display: flex; gap: 10px; overflow-x: auto; scroll-snap-type: x proximity; padding: 4px 2px 10px; -webkit-overflow-scrolling: touch; }
.empty { color: var(--_muted); font-size: 14px; text-align: center; margin: 4px 0; }
.thumb { flex: 0 0 auto; width: 96px; padding: 5px; position: relative; scroll-snap-align: end; border: 1px solid var(--_line); border-radius: 12px;
  background: var(--_paper); cursor: pointer; font: inherit; color: var(--_ink); display: flex; flex-direction: column; gap: 4px; }
.thumb[aria-current="true"] { border: 2px solid var(--_accent); padding: 4px; }
.thumb canvas { width: 100%; aspect-ratio: 1; display: block; border: 1px solid var(--_line); border-radius: 8px; }
.thumb .badge { position: absolute; top: 8px; right: 8px; font-size: 11px; font-weight: 700; color: #fff; border-radius: 6px; padding: 1px 5px; }
.thumb .cap { font-size: 12px; color: var(--_muted); text-align: center; }
`;

const HTML = `
<div class="wrap" part="wrap">
  <div class="pad-wrap">
    <canvas class="pad" part="pad" aria-label="글씨 쓰는 칸"></canvas>
    <div class="resize" role="slider" tabindex="0" aria-label="쓰기 칸 크기" aria-valuemin="${PAD_MIN}" title="끌어서 칸 크기 조절"></div>
    <span class="size-label"></span>
    <svg class="timer" viewBox="0 0 36 36" role="img" aria-label="자동 제출까지 남은 시간">
      <circle class="track" cx="18" cy="18" r="${AUTO_R}"></circle>
      <circle class="ring" cx="18" cy="18" r="${AUTO_R}"></circle>
      <text x="18" y="18"></text>
    </svg>
  </div>
  <div class="toast" part="toast" aria-live="polite"></div>
  <div class="carousel-wrap" part="carousel">
    <div class="carousel" role="list" aria-label="쓴 글자 모음"></div>
    <p class="empty">다 쓴 글자가 여기에 차례로 쌓여요. 눌러서 다시 볼 수 있어요.</p>
  </div>
</div>`;

// 서걱 소리(Web Audio 잡음). 첫 터치 때 만든다(브라우저는 사용자 동작 없이 소리를 막는다)
function makeScratch() {
  let ac, gain;
  return {
    start() {
      if (!ac) {
        ac = new AudioContext();
        const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
        const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 0.8;
        gain = ac.createGain(); gain.gain.value = 0;
        src.connect(bp).connect(gain).connect(ac.destination); src.start();
      }
      ac.resume();
    },
    speed(v) { if (gain) gain.gain.setTargetAtTime(Math.min(0.25, v * 12), ac.currentTime, 0.02); },
    stop() { if (gain) gain.gain.setTargetAtTime(0, ac.currentTime, 0.05); },
  };
}

class HangulWriter extends HTMLElement {
  static observedAttributes = ['char', 'size', 'hide-guide'];

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLE}</style>${HTML}`;
    const q = (s) => root.querySelector(s);
    this._el = {
      padWrap: q('.pad-wrap'), pad: q('canvas.pad'), handle: q('.resize'), sizeLabel: q('.size-label'),
      timer: q('.timer'), ring: q('.timer .ring'), num: q('.timer text'), toast: q('.toast'),
      carousel: q('.carousel'), empty: q('.carousel-wrap .empty'),
    };
    this._ctx = this._el.pad.getContext('2d');
    this._strokes = [];
    this._drawing = null;
    this._pointer = null;
    this._animating = false;
    this._attempts = [];
    this._seq = 0;
    this._viewing = null;
    this._auto = null;
    this._padSize = 420;
    this._scratch = makeScratch();
  }

  // ---------- 속성 ----------
  get char() { return this.getAttribute('char') || 'ㄱ'; }
  set char(v) { this.setAttribute('char', v); }
  get device() { return this.getAttribute('device') || 'finger'; }
  get autoSubmit() { const v = this.getAttribute('auto-submit'); return v === null ? 3 : Number(v); }
  get attempts() { return this._attempts.map((a) => ({ ...a })); }
  get strokes() { return this._strokes.map((s) => s.map((p) => ({ ...p }))); }
  get viewing() { return this._viewing; }

  connectedCallback() {
    if (this._connected) return;
    this._connected = true;
    const { pad, handle } = this._el;
    pad.addEventListener('pointerdown', (e) => this._down(e));
    pad.addEventListener('pointermove', (e) => this._move(e));
    pad.addEventListener('pointerup', (e) => this._up(e));
    pad.addEventListener('pointercancel', (e) => this._up(e));
    handle.addEventListener('pointerdown', (e) => this._resizeDown(e));
    handle.addEventListener('pointermove', (e) => this._resizeMove(e));
    handle.addEventListener('pointerup', (e) => this._resizeUp(e));
    handle.addEventListener('pointercancel', (e) => this._resizeUp(e));
    handle.addEventListener('keydown', (e) => {
      const d = { ArrowRight: PAD_STEP, ArrowUp: PAD_STEP, ArrowLeft: -PAD_STEP, ArrowDown: -PAD_STEP }[e.key];
      if (d) { e.preventDefault(); this._setSize(this._padSize + d); this._emit('hw-resize', { size: this._padSize }); }
    });
    // 부품 폭이 바뀌면(화면 회전 등) 칸 크기를 다시 맞춘다
    this._ro = new ResizeObserver(() => this._setSize(this._padSize));
    this._ro.observe(this);
    this._padSize = Number(this.getAttribute('size')) || 420;
    this._setSize(this._padSize);
    this._renderCarousel();
  }

  disconnectedCallback() { this._cancelAuto(); this._ro?.disconnect(); this._connected = false; }

  attributeChangedCallback(name, oldV, newV) {
    if (!this._connected || oldV === newV) return;
    if (name === 'char' && !this._loading) this._reset();
    if (name === 'size') this._setSize(Number(newV) || 420);
    if (name === 'hide-guide') this._redraw();
  }

  // ---------- 공개 메서드 ----------
  /** 지금 쓴 글씨를 채점한다('다 썼어요'). 캐러셀에서 불러온 글씨면 그 결과를 다시 알린다. */
  submit() {
    this._cancelAuto();
    if (this._viewing) {
      const a = this._attempts.find((x) => x.id === this._viewing);
      if (a) this._emit('hw-submit', { char: a.char, result: a.result, feedback: feedbackKo(a.result), attempt: { ...a } });
      return;
    }
    const char = this.char, device = this.device;
    const result = evaluate(char, this._strokes, { device });
    let attempt = null;
    if (this._strokes.length) {
      attempt = { id: ++this._seq, char, device, strokes: this._strokes, result, n: this._attempts.filter((x) => x.char === char).length + 1 };
      this._attempts.push(attempt);
      if (this.hasAttribute('carousel')) this._sendToCarousel(attempt);
      this._strokes = []; // 새 글쓰기 준비
      this._redraw();
    }
    this._emit('hw-submit', { char, result, feedback: feedbackKo(result), attempt: attempt && { ...attempt } });
    return result;
  }

  /** 쓰기 칸을 비운다(다시 쓰기). */
  clear() { this._cancelAuto(); this._leaveViewing(); this._strokes = []; this._toast(''); this._redraw(); }

  /** 획순을 차례로 그려 보여 준다. */
  async animate() {
    if (this._animating) return;
    this._cancelAuto();
    this._animating = true;
    const n = getTemplate(this.char).strokes.length;
    for (let i = 0; i < n; i++) {
      for (let t = 0; t <= 1.001; t += 0.05) {
        this._ctx.clearRect(0, 0, 1, 1);
        this._drawGuide(i, t);
        await new Promise((r) => setTimeout(r, 25));
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    this._animating = false;
    this._redraw();
  }

  /** 캐러셀의 기록을 큰 칸으로 불러온다. */
  load(id) {
    const a = this._attempts.find((x) => x.id === id);
    if (!a) return;
    this._cancelAuto();
    this._loading = true;
    this.setAttribute('char', a.char);
    this._loading = false;
    this._viewing = id;
    this._strokes = a.strokes.map((s) => s.map((p) => ({ ...p })));
    this._toast('불러온 글씨예요. 펜을 대면 새로 쓰기 시작해요.');
    this._redraw();
    this._renderCarousel();
    this._emit('hw-load', { attempt: { ...a } });
  }

  /** 획을 직접 넣는다(확인·자동 시험용). 좌표는 칸 기준 0~1. */
  setStrokes(strokes) { this._leaveViewing(); this._strokes = strokes.map((s) => s.map((p) => ({ x: p.x, y: p.y }))); this._redraw(); }

  // ---------- 그리기 ----------
  _css(name, fallback) { return getComputedStyle(this).getPropertyValue(name).trim() || fallback; }

  _fit() {
    const pad = this._el.pad, dpr = window.devicePixelRatio || 1, size = pad.clientWidth || this._padSize;
    pad.width = size * dpr; pad.height = size * dpr;
    this._ctx.setTransform(dpr * size, 0, 0, dpr * size, 0, 0); // 좌표를 0~1로 쓰기
    this._redraw();
  }

  _line(points, color, width) {
    if (!points.length) return;
    const c = this._ctx;
    c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(points[0].x, points[0].y);
    for (const p of points.slice(1)) c.lineTo(p.x, p.y);
    if (points.length === 1) c.lineTo(points[0].x + 0.001, points[0].y);
    c.stroke();
  }

  _drawGuide(upto = Infinity, partial = 1) {
    const c = this._ctx, line = this._css('--hw-line', '#e3e1da');
    c.save(); c.setLineDash([0.015, 0.015]);
    this._line([{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }], line, 0.004);
    this._line([{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], line, 0.004);
    c.restore();
    if (this.hasAttribute('hide-guide') && upto === Infinity) return;
    const guide = this._css('--hw-guide', 'rgba(59, 91, 219, 0.13)'), accent = this._css('--hw-accent', '#3b5bdb');
    getTemplate(this.char).strokes.forEach((s, i) => {
      if (i > upto) return;
      const pts = i === upto ? s.points.slice(0, Math.max(1, Math.ceil(s.points.length * partial))) : s.points;
      this._line(pts, guide, 0.07);
      const p = s.points[0]; // 획 번호와 시작점
      c.fillStyle = accent; c.beginPath(); c.arc(p.x, p.y, 0.022, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.font = 'bold 0.03px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(i + 1), p.x, p.y + 0.001);
    });
  }

  _redraw() {
    this._ctx.clearRect(0, 0, 1, 1);
    this._drawGuide();
    const ink = this._css('--hw-ink', '#1d2433');
    for (const s of this._strokes) this._line(s, ink, 0.035);
    if (this._drawing) this._line(this._drawing, ink, 0.035);
  }

  // ---------- 입력 ----------
  _point(e) {
    const r = this._el.pad.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }

  _down(e) {
    if (this._animating || this._drawing) return;
    if (this.hasAttribute('pen-only') && e.pointerType !== 'pen') return; // 손바닥·손가락 터치 무시
    e.preventDefault();
    this._cancelAuto();
    this._leaveViewing();
    this._pointer = e.pointerId;
    try { this._el.pad.setPointerCapture(e.pointerId); } catch {}
    this._drawing = [this._point(e)];
    if (!this.hasAttribute('muted')) this._scratch.start();
  }

  _move(e) {
    if (!this._drawing || e.pointerId !== this._pointer) return;
    // 펜슬은 화면 갱신보다 촘촘하게 점을 보내므로 묶인 점까지 받는다
    const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) {
      const p = this._point(ev), last = this._drawing[this._drawing.length - 1];
      this._scratch.speed(Math.hypot(p.x - last.x, p.y - last.y));
      this._drawing.push(p);
    }
    this._redraw();
  }

  _up(e) {
    if (!this._drawing || e.pointerId !== this._pointer) return;
    this._pointer = null;
    this._scratch.stop();
    const s = this._drawing; this._drawing = null;
    const char = this.char;
    if (this.hasAttribute('guided')) {
      const expected = this._strokes.length;
      if (expected < getTemplate(char).strokes.length) {
        const r = checkStroke(char, expected, s, { device: this.device });
        if (!r.ok) {
          const reason = r.wrongOrder ? 'order' : 'direction';
          this._toast(reason === 'order' ? `순서가 달라요! ${expected + 1}번 획을 먼저 써요.` : `방향이 반대예요! ${expected + 1}번 획의 동그라미에서 시작해요.`);
          const pad = this._el.pad; pad.classList.remove('shake'); void pad.offsetWidth; pad.classList.add('shake');
          this._redraw();
          this._emit('hw-reject', { char, expected, reason });
          return;
        }
      }
    }
    this._toast('');
    this._strokes.push(s);
    this._redraw();
    this._emit('hw-stroke', { char, index: this._strokes.length - 1 });
    this._startAuto();
  }

  // ---------- 자동 제출 ----------
  _cancelAuto() {
    if (this._auto) cancelAnimationFrame(this._auto.raf);
    this._auto = null;
    this._el.timer.classList.remove('running');
  }

  _startAuto() {
    this._cancelAuto();
    const sec = this.autoSubmit;
    if (!(sec > 0) || !this._strokes.length) return;
    const dur = sec * 1000, t0 = performance.now();
    this._el.timer.classList.add('running');
    const tick = (now) => {
      const used = Math.min(1, (now - t0) / dur);
      this._el.ring.style.strokeDashoffset = String(AUTO_C * used);
      this._el.num.textContent = String(Math.max(1, Math.ceil((dur - (now - t0)) / 1000)));
      if (used >= 1) { this._cancelAuto(); this.submit(); return; }
      this._auto.raf = requestAnimationFrame(tick);
    };
    this._auto = { raf: requestAnimationFrame(tick) };
  }

  // ---------- 크기 조절 ----------
  _setSize(px) {
    const max = Math.max(PAD_MIN, this.clientWidth || px);
    this._padSize = Math.round(Math.max(PAD_MIN, Math.min(max, px)));
    this.style.setProperty('--_size', this._padSize + 'px');
    const h = this._el.handle;
    h.setAttribute('aria-valuemax', String(Math.round(max)));
    h.setAttribute('aria-valuenow', String(this._padSize));
    h.setAttribute('aria-valuetext', `${this._padSize}픽셀`);
    this._el.sizeLabel.textContent = `${this._padSize}px`;
    this._fit();
  }

  _resizeDown(e) {
    e.preventDefault();
    try { this._el.handle.setPointerCapture(e.pointerId); } catch {}
    this._rs = { id: e.pointerId, x: e.clientX, y: e.clientY, size: this._el.padWrap.getBoundingClientRect().width };
    this._el.padWrap.classList.add('resizing');
  }

  _resizeMove(e) {
    if (!this._rs || e.pointerId !== this._rs.id) return;
    const dx = e.clientX - this._rs.x, dy = e.clientY - this._rs.y; // 더 많이 움직인 쪽을 따름
    this._setSize(this._rs.size + (Math.abs(dx) > Math.abs(dy) ? dx : dy));
  }

  _resizeUp(e) {
    if (!this._rs || e.pointerId !== this._rs.id) return;
    this._rs = null;
    this._el.padWrap.classList.remove('resizing');
    this._emit('hw-resize', { size: this._padSize });
  }

  // ---------- 캐러셀 ----------
  _drawThumb(canvas, strokes) {
    const dpr = window.devicePixelRatio || 1, size = canvas.clientWidth || 84;
    canvas.width = size * dpr; canvas.height = size * dpr;
    const c = canvas.getContext('2d');
    c.setTransform(size * dpr, 0, 0, size * dpr, 0, 0);
    c.strokeStyle = this._css('--hw-line', '#e3e1da'); c.lineWidth = 1 / size; c.setLineDash([3 / size, 3 / size]);
    c.beginPath(); c.moveTo(0.5, 0); c.lineTo(0.5, 1); c.moveTo(0, 0.5); c.lineTo(1, 0.5); c.stroke();
    c.setLineDash([]); c.strokeStyle = this._css('--hw-ink', '#1d2433'); c.lineWidth = 0.05; c.lineCap = 'round'; c.lineJoin = 'round';
    for (const st of strokes) {
      c.beginPath(); c.moveTo(st[0].x, st[0].y);
      for (const p of st.slice(1)) c.lineTo(p.x, p.y);
      if (st.length === 1) c.lineTo(st[0].x + 0.001, st[0].y);
      c.stroke();
    }
  }

  _renderCarousel() {
    const box = this._el.carousel;
    box.replaceChildren();
    this._el.empty.hidden = this._attempts.length > 0;
    for (const a of this._attempts) {
      const b = document.createElement('button');
      b.className = 'thumb'; b.dataset.id = a.id; b.setAttribute('role', 'listitem');
      b.setAttribute('aria-current', String(a.id === this._viewing));
      b.setAttribute('aria-label', `${a.char} ${a.n}번째, ${a.result.score}점. 눌러서 불러오기`);
      const cv = document.createElement('canvas');
      const badge = document.createElement('span'); badge.className = 'badge';
      badge.textContent = `${a.result.grade} ${a.result.score}`;
      badge.style.background = `var(${GRADE_VAR[a.result.grade]}, ${{ S: '#2f9e44', A: '#2f9e44', B: '#3b5bdb', C: '#e8590c', F: '#c92a2a' }[a.result.grade]})`;
      const cap = document.createElement('span'); cap.className = 'cap'; cap.textContent = `${a.char} · ${a.n}번째`;
      b.append(cv, badge, cap);
      b.addEventListener('click', () => this.load(a.id));
      box.append(b);
      this._drawThumb(cv, a.strokes);
    }
  }

  // 쓴 칸이 작아지며 캐러셀 끝 카드 자리로 날아가는 효과
  _sendToCarousel(a) {
    const pad = this._el.pad, from = pad.getBoundingClientRect(), snapshot = pad.toDataURL();
    this._renderCarousel();
    const box = this._el.carousel;
    box.scrollLeft = box.scrollWidth;
    const card = box.querySelector(`.thumb[data-id="${a.id}"]`);
    if (!card || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = card.querySelector('canvas').getBoundingClientRect();
    card.style.opacity = '0';
    const img = new Image();
    img.src = snapshot;
    img.style.cssText = `position:fixed;left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px;`
      + 'z-index:50;pointer-events:none;border-radius:14px;background:#fff;box-shadow:0 8px 24px rgba(0,0,0,.18);transform-origin:0 0';
    this.shadowRoot.append(img);
    const anim = img.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})`, opacity: 0.85 },
    ], { duration: 480, easing: 'cubic-bezier(.3,.7,.2,1)' });
    anim.onfinish = () => { img.remove(); card.style.opacity = ''; };
  }

  _leaveViewing() {
    if (!this._viewing) return;
    this._viewing = null;
    this._strokes = [];
    this._toast('');
    this._renderCarousel();
  }

  _reset() { this._cancelAuto(); if (this._viewing) { this._viewing = null; this._renderCarousel(); } this._strokes = []; this._toast(''); this._redraw(); }

  _toast(msg) { this._el.toast.textContent = msg; }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true })); }
}

if (!customElements.get('hangul-writer')) customElements.define('hangul-writer', HangulWriter);
export { HangulWriter };
