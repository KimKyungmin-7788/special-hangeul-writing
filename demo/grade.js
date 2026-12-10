// 함께 채점(/grade): 교사 여러 명이 이름으로 로그인해 오늘 몫의 글씨를 등급 + 가장 큰 문제 하나로 매기고, 서로 비교한다.
// 매긴 것은 hw_ratings(교사마다 한 줄)에 저장하고, 엔진 표본 칸(hw_attempts.dev_*)에는
//  - 혼자 맡은 글씨: 바로
//  - 함께 채점 글씨: 모두 같은 등급이면 바로, 다르면 '서로 비교'에서 최종 등급을 고른 뒤
// 들어간다. 그래서 매일 반영 절차(tools/APPLY.md)는 그대로다.
import { getTemplate } from '../src/engine.js';
import { LABELS, LABEL_BY_CODE } from '../src/labels.js';
import { RUBRIC } from './rubric.js';
import { auth, isAdmin, nameToEmail, listRaters, listRatings, saveRating, listAttempts, updateAttempt, submitBatch, listPendingForMe } from './server.js';
import { buildQueue, buildPrepQueue, prepItemOf, PREP_TARGET_PER_AREA, compareRatings, compareDetail, GRADE_KEYS, X_KINDS, attemptPatch, isCommon, gradeOf, SET_SIZE, DAILY_SETS } from './grade-queue.js';
import { PREP_LABELS, PREP_LABEL_BY_CODE, STEPS as PREP_STEPS, SHEET_W, parsePath } from '../src/prewrite.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const GRADES = [['S', '90~100', '바르게'], ['A', '80~89', '작은 흠'], ['B', '70~79', '고칠 점 뚜렷'], ['C', '60~69', '여러 문제'], ['F', '0~59', '크게 틀림']];
const labelOf = (c) => LABEL_BY_CODE[c] || PREP_LABEL_BY_CODE[c];
const issueName = (code) => { if (!code) return '문제 없음'; if (code === 'OTHER') return '기타'; const strong = code.endsWith('!'); const n = labelOf(code.replace('!', ''))?.name || code; return n + (strong ? '(뚜렷)' : ''); };
const chName = (r) => { const it = prepItemOf(r); return it ? `${it.id} ${it.name} · ${'①②③④'[r.prep_step - 1]} ${PREP_STEPS[r.prep_step - 1].short}` : r.ch; };
const gradeName = (g) => (g === 'X' ? '점수 대상 아님' : g);
// 한 사람의 채점을 짧게: 'B' · '낙서' · '잘못 찍힘'
const ratingName = (r) => (r.grade === 'X' ? X_KINDS[r.main_issue] || '점수 대상 아님' : r.grade);

// ---------- 로그인(이 탭에만) ----------
const SESSION_KEY = 'hw-grade-session';
let session = null;
try { session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch {}
const saveSession = (s) => { session = s; try { s ? sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)) : sessionStorage.removeItem(SESSION_KEY); } catch {} };
const fromToken = (t) => ({ access: t.access_token, refresh: t.refresh_token, exp: Date.now() + (t.expires_in - 60) * 1000, uid: t.user?.id, email: t.user?.email });
// 로그인은 이 화면 한 곳. 운영자 계정이면 채점실(/dev)로 세션을 넘겨 보낸다(같은 탭)
const DEV_SESSION_KEY = 'hw-dev-session';
async function token() {
  if (!session) throw Object.assign(new Error('login'), { status: 401 });
  if (Date.now() > session.exp) saveSession(fromToken(await auth.refresh(session.refresh)));
  return session.access;
}
async function withAuth(fn) {
  try { return await fn(await token()); } catch (e) {
    if (e.status === 401 || e.message === 'login') { saveSession(null); showLogin('다시 로그인해 주세요.'); }
    throw e;
  }
}
function showLogin(msg = '') {
  $('login').hidden = false; $('app').hidden = true; $('logout').hidden = true; $('sendBtn').hidden = true; $('who').textContent = '';
  $('loginErr').textContent = msg; $('name').focus();
}
$('loginBtn').onclick = async () => {
  const name = $('name').value.trim(); $('loginErr').textContent = '';
  if (!name || !$('password').value) { $('loginErr').textContent = '이름과 비밀번호를 넣어 주세요.'; return; }
  $('loginBtn').disabled = true;
  try { saveSession(fromToken(await auth.signIn(name.includes('@') ? name : nameToEmail(name), $('password').value))); $('password').value = ''; enter(); }
  catch { $('loginErr').textContent = '이름이나 비밀번호가 맞지 않아요.'; }
  finally { $('loginBtn').disabled = false; }
};
$('password').onkeydown = (e) => { if (e.key === 'Enter') $('loginBtn').click(); };
$('logout').onclick = async () => { if (session) await auth.signOut(session.access); saveSession(null); showLogin(); };

// ---------- 상태 ----------
let raters = [], me = null, rows = [], ratings = [], queue = [], qi = 0, setStarted = false, pending = new Set();
const byId = new Map();
const nameOf = (uid) => raters.find((r) => r.user_id === uid)?.display_name || '다른 선생님';
const isToday = (s) => new Date(s).toDateString() === new Date().toDateString();

async function enter() {
  try {
    if (await withAuth((t) => isAdmin(t))) {
      try { sessionStorage.setItem(DEV_SESSION_KEY, JSON.stringify(session)); } catch {}
      saveSession(null); location.replace('/dev'); return;
    }
    raters = await withAuth((t) => listRaters(t));
    me = raters.find((r) => r.user_id === session.uid) || null;
  } catch { return; }
  if (!me) { saveSession(null); showLogin('채점 선생님이나 운영자로 등록된 계정이 아니에요.'); return; }
  $('login').hidden = true; $('app').hidden = false; $('logout').hidden = false;
  document.activeElement?.blur(); // 숨긴 비밀번호 칸에 커서가 남으면 숫자키·Enter가 안 먹는다
  $('who').textContent = `${me.display_name} 선생님`;
  await reload();
}

async function fetchRows() {
  const out = [];
  for (let off = 0; off < 20000; off += 1000) {
    const q = new URLSearchParams({ select: 'id,ch,prep_step,writer,engine_score,dev_score,dev_labeled_at,created_at,batch_id', order: 'created_at.asc', limit: '1000', offset: String(off) });
    const { rows: r } = await withAuth((t) => listAttempts(t, q.toString()));
    out.push(...r); if (r.length < 1000) break;
  }
  return out;
}
async function reload() {
  $('toast').textContent = '불러오는 중…';
  try {
    let p;
    [rows, { rows: ratings }, p] = await Promise.all([fetchRows(), withAuth((t) => listRatings(t, 'select=*&limit=5000')),
      withAuth((t) => listPendingForMe(t)).catch(() => [])]);
    // 다른 선생님이 매기고 나를 기다리는 함께 채점 글씨(번호만). 다음 세트 맨 앞에 온다
    pending = new Set((p || []).map((x) => (typeof x === 'string' ? x : Object.values(x)[0])));
  } catch { $('toast').textContent = '불러오지 못했어요. 인터넷을 확인해 주세요.'; return; }
  byId.clear(); for (const r of rows) byId.set(r.id, r);
  $('toast').textContent = '';
  rebuildQueue();
  renderSend();
}
function myRatings() { return ratings.filter((r) => r.rater === me.user_id); }

// ---------- 세트: 20개씩, 하루 기본 3세트(더 받을 수 있음) ----------
// 세트에 든 글씨는 이 기기에 날짜·세트 번호별로 기억해, 화면을 다시 열어도 같은 세트를 이어서 한다
const dayKey = () => new Date().toLocaleDateString('sv'); // 2026-12-02
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
// 한글 글씨와 쓰기 준비는 세트·하루 몫을 따로 센다(이 기기에 고른 쪽을 기억)
let mode = store.get('hw-grade-mode', 'hangul');
const isPrepId = (id) => byId.get(id)?.prep_step != null;
const setKey = (no) => `hw-grade-${mode === 'prep' ? 'prep-' : ''}set:${me.user_id}:${dayKey()}:${no}`;
const extraKey = () => `hw-grade-${mode === 'prep' ? 'prep-' : ''}extra:${me.user_id}:${dayKey()}`;
function setState() {
  const today = myRatings().filter((r) => isToday(r.updated_at || r.created_at) && isPrepId(r.attempt_id) === (mode === 'prep')).length;
  const max = DAILY_SETS + store.get(extraKey(), 0);
  const no = Math.floor(today / SET_SIZE) + 1, inSet = today % SET_SIZE;
  return { today, max, no, inSet, overDaily: no > max };
}
function renderProgress() {
  const s = setState();
  $('setNo').textContent = Math.min(s.no, s.max); $('setMax').textContent = s.max;
  $('inSet').textContent = s.overDaily ? SET_SIZE : s.inSet; $('setSize').textContent = SET_SIZE;
  $('setBar').max = SET_SIZE; $('setBar').value = s.overDaily ? SET_SIZE : s.inSet;
  $('today').textContent = s.today;
  return s;
}
function rebuildQueue() {
  const s = renderProgress();
  const mine = new Set(myRatings().map((r) => r.attempt_id));
  const open = (it) => !mine.has(it.id) && byId.has(it.id) && (!byId.get(it.id).dev_labeled_at || isCommon(it.id));
  let items = store.get(setKey(s.no), null);
  if (items) setStarted = true;
  // 세트 고르기: 이번 세트에 아직 남은 수만큼(건너뛴 것·남이 끝낸 것이 빠지면 채움)
  const need = SET_SIZE - s.inSet;
  let left = (items || []).filter(open);
  if (left.length < need) {
    const used = new Set((items || []).map((it) => it.id));
    for (let k = 1; k < s.no; k++) for (const it of store.get(setKey(k), [])) used.add(it.id);
    const more = (mode === 'prep' ? buildPrepQueue : buildQueue)({ rows, me: me.user_id, raters, ratedByMe: mine, ratedByOthers: pending, exclude: used, size: need - left.length }).picked
      .map(({ id, ch, band, reason, common }) => ({ id, ch, band, reason, common }));
    items = (items || []).concat(more); left = left.concat(more);
    if (setStarted) store.set(setKey(s.no), items);
  }
  queue = left.map((it) => ({ ...byId.get(it.id), ...it })); qi = 0;
  const res = (mode === 'prep' ? buildPrepQueue : buildQueue)({ rows, me: me.user_id, raters, ratedByMe: mine, ratedByOthers: pending, size: 0 });
  $('goal').textContent = mode === 'prep'
    ? (res.leftToTarget ? `영역마다 ${PREP_TARGET_PER_AREA}개까지 남은 채점 ${res.leftToTarget}개` : `모든 영역이 ${PREP_TARGET_PER_AREA}개를 채웠어요`)
    : (res.leftToTarget ? `모든 글자 5개까지 남은 채점 ${res.leftToTarget}개` : '모든 글자가 5개를 채웠어요');
  showItem();
}
function startSet() {
  const s = setState();
  setStarted = true;
  store.set(setKey(s.no), queue.map(({ id, ch, band, reason, common }) => ({ id, ch, band, reason, common })));
  showItem();
}
$('nextSetBtn').onclick = () => { setStarted = false; rebuildQueue(); startSet(); };
const addSet = () => {
  const before = setState();
  store.set(extraKey(), store.get(extraKey(), 0) + 1);
  // 오늘 몫을 다 한 뒤에 누르면 새 세트를 바로 시작, 하는 중에 누르면 하루 세트 수만 늘린다
  if (before.overDaily) { setStarted = false; rebuildQueue(); startSet(); } else renderProgress();
};
$('moreBtn').onclick = addSet;
function setMode(m) {
  mode = m; store.set('hw-grade-mode', m);
  document.querySelectorAll('#modes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  renderChips();
  $('anchorsTitle').hidden = $('anchors').hidden = $('guideBox').hidden = m === 'prep';
  $('numHint').textContent = m === 'prep' ? '파란 선 = 따라 그릴 모양(보고 그리기는 자리가 달라도 돼요)' : '주황 숫자 = 학생이 그은 차례, 파란 숫자 = 바른 차례';
  if (me) { setStarted = false; rebuildQueue(); }
}
document.querySelectorAll('#modes button').forEach((b) => { b.onclick = () => setMode(b.dataset.mode); });
$('addSet').onclick = addSet;

// ---------- 그리기 ----------
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
// 한글은 정사각형(0~1), 쓰기 준비(prep)는 가로 활동지(가로 0~SHEET_W, 세로 0~1). 둘 다 높이를 1로 그린다
function draw(cv, strokes, { upTo = Infinity, guideCh = null, numbers = true, prep = null } = {}) {
  cv.style.aspectRatio = prep ? String(SHEET_W) : '1';
  const c = cv.getContext('2d'), dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 120, h = prep ? w / SHEET_W : w;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  c.setTransform(h * dpr, 0, 0, h * dpr, 0, 0); c.clearRect(0, 0, prep ? SHEET_W : 1, 1);
  const line = (pts, color, lw, dash) => {
    if (!pts.length) return;
    c.save(); if (dash) c.setLineDash(dash); c.strokeStyle = color; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) c.lineTo(p.x, p.y); if (pts.length === 1) c.lineTo(pts[0].x + 0.001, pts[0].y);
    c.stroke(); c.restore();
  };
  const dot = (p, color, r, label) => {
    c.fillStyle = color; c.beginPath(); c.arc(p.x, p.y, r, 0, Math.PI * 2); c.fill();
    if (label) { c.fillStyle = '#fff'; c.font = `bold ${r * 1.25}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(label, p.x, p.y + 0.001); }
  };
  if (!prep) {
    line([{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }], css('--line'), 0.004, [0.015, 0.015]);
    line([{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], css('--line'), 0.004, [0.015, 0.015]);
  } else if (guideCh) parsePath(prep.d).forEach((s) => line(s.pts, css('--guide'), 0.05));
  const tpl = !prep && guideCh && getTemplate(guideCh);
  if (tpl) {
    tpl.strokes.forEach((s) => line(s.points, css('--guide'), 0.07));
    if (numbers) tpl.strokes.forEach((s, i) => dot(s.points[0], 'rgba(59, 91, 219, 0.4)', 0.02, String(i + 1)));
  }
  const t0 = strokes[0]?.[0]?.[2] ?? 0;
  strokes.forEach((s, i) => {
    const pts = [];
    for (let k = 0; k < s.length; k++) {
      const at = (s[k][2] ?? k * 16) - t0;
      if (at > upTo) break;
      pts.push({ x: s[k][0], y: s[k][1] });
    }
    if (!pts.length) return;
    line(pts, css('--ink'), 0.035);
    if (numbers) dot(pts[0], css('--warn'), 0.024, String(i + 1));
  });
}
let raf = null;
function play(cv, strokes, guideCh, prep = null) {
  cancelAnimationFrame(raf);
  const t0 = strokes[0]?.[0]?.[2] ?? 0, end = Math.max(0, ...strokes.flat().map((p, k) => (p[2] ?? k * 16) - t0));
  const total = Math.min(end, 8000), speed = end > 8000 ? end / 8000 : 1; // 길면 8초 안에
  const start = performance.now();
  const step = (now) => {
    const t = (now - start) * speed;
    draw(cv, strokes, { upTo: t, guideCh, prep });
    if (t < end) raf = requestAnimationFrame(step);
  };
  if (!total) draw(cv, strokes, { guideCh, prep }); else raf = requestAnimationFrame(step);
}

// ---------- 채점 화면 ----------
let cur = null, pick = { grade: null, issue: undefined };
const grades = $('grades');
for (const [g, range, say] of GRADES) {
  const b = el('button', { className: 'g', type: 'button' }, el('b', { textContent: g }), el('small', { textContent: range }), el('small', { textContent: say }));
  b.dataset.g = g; b.setAttribute('aria-pressed', 'false'); b.onclick = () => setGrade(g); grades.append(b);
}
// 점수 대상 아님: 까닭을 바로 고른다(낙서 / 잘못 찍힘). 알아보기 어렵게 뭉개진 글씨는 여기가 아니라 등급(대개 F)
const xrow = $('xkinds');
for (const [tag, def] of [['SCRIBBLE', '글자를 쓰려 하지 않고 장난으로 그었어요'], ['MISTOUCH', '실수로 찍힘, 화면 오류, 다른 글자를 씀']]) {
  const xb = el('button', { className: 'g x', type: 'button', title: def }, el('b', { textContent: X_KINDS[tag] }), el('small', { textContent: def }));
  xb.dataset.g = `X.${tag}`; xb.setAttribute('aria-pressed', 'false'); xb.onclick = () => setGrade(`X.${tag}`); xrow.append(xb);
}
const allGradeBtns = () => [...grades.querySelectorAll('.g'), ...xrow.querySelectorAll('.g')];
function setGrade(g) {
  pick.grade = g && g.startsWith('X.') ? 'X' : g; pick.xkind = g && g.startsWith('X.') ? g.slice(2) : null;
  allGradeBtns().forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.g === g)));
  // 점수 대상 아님이면 가장 큰 문제는 고르지 않는다(칩을 비우고 흐리게)
  issues.classList.toggle('off', pick.grade === 'X');
  if (pick.grade === 'X') { pick.issue = undefined; issues.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-pressed', 'false')); $('strongBox').hidden = true; }
  // 바르게(S)면 '문제 없음'을 미리 골라 둔다
  if (g === 'S' && pick.issue === undefined) setIssue(null);
  updateSave();
}
const issues = $('issues');
const chip = (code, name, def) => { const b = el('button', { className: 'chip', type: 'button', textContent: name, title: def || '' }); b.dataset.code = code ?? ''; b.onclick = () => setIssue(code); return b; };
function renderChips() {
  issues.replaceChildren(chip(null, '문제 없음'), ...(mode === 'prep' ? PREP_LABELS : LABELS).map((l) => chip(l.code, l.name, l.def)), chip('OTHER', '기타(메모에 적기)', '맞는 항목이 없으면 메모에 적어 주세요'));
}
function setIssue(code) {
  if (pick.grade === 'X') { pick.grade = null; pick.xkind = null; issues.classList.remove('off'); allGradeBtns().forEach((b) => b.setAttribute('aria-pressed', 'false')); }
  pick.issue = code;
  issues.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.code === (code ?? ''))));
  $('strongBox').hidden = !(code && labelOf(code)?.severity);
  if ($('strongBox').hidden) $('strong').checked = false;
  // 기타: 메모를 펼치고 한 줄 적어야 저장
  if (code === 'OTHER') { $('memoBox').open = true; $('note').placeholder = '어떤 문제인지 한 줄 적어 주세요(꼭)'; $('note').focus(); }
  updateSave();
}
const needNote = () => pick.grade !== 'X' && pick.issue === 'OTHER' && !$('note').value.trim();
function updateSave() { $('save').disabled = !cur || !pick.grade || (pick.grade !== 'X' && pick.issue === undefined) || needNote(); }
$('note').oninput = () => updateSave();
$('score').oninput = () => { const v = Number($('score').value); if ($('score').value !== '' && v >= 0 && v <= 100) setGrade(gradeOf(v)); };

// 등급 기준표(채점실 기준표에서 줄 이름·점수 범위·짧은 설명)
$('rubricTable').append(...RUBRIC.map((r) => el('tr', {}, el('td', {}, el('b', { textContent: r.name }), el('br'), r.short), el('td', { textContent: r.band[0] == null ? '—' : `${r.band[0]}~${r.band[1]}` }))));

const anchorCache = new Map();
async function anchors(ch) {
  if (!anchorCache.has(ch)) {
    const q = new URLSearchParams({ select: 'dev_grade,strokes,dev_note', ch: `eq.${ch}`, dev_grade: 'not.is.null', prep_step: 'is.null', order: 'dev_labeled_at.desc', limit: '80' });
    anchorCache.set(ch, withAuth((t) => listAttempts(t, q.toString())).then((r) => r.rows).catch(() => []));
  }
  const list = await anchorCache.get(ch);
  if (cur?.ch !== ch) return;
  const box = $('anchors'); box.replaceChildren();
  for (const [g] of GRADES) {
    // 두 선생님이 같은 등급을 줬거나(일치) 이야기해서 정한(합의) 글씨를 먼저 보여 준다
    const agreed = (r) => /^(합의|일치):/.test(r.dev_note || '');
    const a = list.find((r) => r.dev_grade === g && agreed(r)) || list.find((r) => r.dev_grade === g);
    const cv = el('canvas');
    box.append(el('div', { className: 'anchor' }, cv, el('b', { textContent: g }), !a ? '없음' : agreed(a) ? el('span', { className: 'agreed', textContent: '함께 정함' }) : '한 명'));
    if (a) requestAnimationFrame(() => draw(cv, a.strokes, { numbers: false }));
  }
}

async function showItem() {
  cancelAnimationFrame(raf);
  const s = renderProgress();
  // 세트 사이 쉬는 화면: 세트를 막 끝냈거나(다음 세트 시작 전) 오늘 몫을 다 했을 때
  let pause = null;
  if (s.overDaily) pause = { title: `오늘 몫 ${s.max}세트를 다 했어요! 🎉`, sub: `오늘 ${s.today}개를 채점했어요. 더 하고 싶으면 세트를 추가해요.`, next: false };
  else if (!setStarted && s.inSet === 0 && s.today > 0) pause = { title: `${s.no - 1}세트를 마쳤어요!`, sub: `오늘 ${s.max}세트 중 ${s.no - 1}세트 끝. 잠깐 쉬었다가 다음 세트를 시작해요.`, next: true };
  else if (!queue.length) pause = { title: '지금 맡을 글씨가 없어요.', sub: '학생들이 글씨를 더 쓰면 다시 생겨요.', next: false };
  else if (qi >= queue.length) pause = { title: '이 세트에서 남은 글씨는 건너뛴 것뿐이에요.', sub: '건너뛴 글씨를 다시 볼까요?', next: false, again: true };
  $('work').hidden = !!pause; $('done').hidden = !pause;
  if (pause) {
    cur = null;
    $('doneTitle').textContent = pause.title; $('doneSub').textContent = pause.sub;
    $('nextSetBtn').hidden = !pause.next && !pause.again; $('nextSetBtn').textContent = pause.again ? '건너뛴 글씨 다시 보기' : '다음 세트 시작';
    $('nextSetBtn').onclick = pause.again ? () => { qi = 0; showItem(); } : () => { setStarted = false; rebuildQueue(); startSet(); };
    $('moreBtn').hidden = !s.overDaily;
    return;
  }
  if (!setStarted) { setStarted = true; store.set(setKey(s.no), queue.map(({ id, ch, band, reason, common }) => ({ id, ch, band, reason, common }))); }
  const item = queue[qi];
  cur = null; pick = { grade: null, issue: undefined };
  allGradeBtns().forEach((b) => b.setAttribute('aria-pressed', 'false')); pick.xkind = null;
  issues.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  $('strongBox').hidden = true; $('score').value = ''; $('note').value = ''; $('strong').checked = false;
  $('ch').textContent = chName(item); $('ch').style.fontSize = item.prep_step ? '22px' : ''; $('why').textContent = item.common ? `함께 채점 · ${item.reason}` : item.reason;
  $('why').className = `why${item.common ? ' common' : ''}`;
  // 메모: 함께 채점 글씨에서는 펼쳐 두고(의견이 갈릴 때 도움), 나머지는 접어 둔다
  $('memoBox').open = !!item.common;
  $('note').placeholder = item.common ? '의견이 갈릴 것 같으면 한 줄(예: 넘어감이 살짝인지 뚜렷인지 애매)' : '다른 선생님과 맞출 때 도움이 될 말';
  $('meta').textContent = '불러오는 중…';
  let full;
  try {
    const q = new URLSearchParams({ select: 'id,ch,prep_step,writer,device,motor_support,strokes,engine_score', id: `eq.${item.id}` });
    [full] = (await withAuth((t) => listAttempts(t, q.toString()))).rows;
  } catch { $('meta').textContent = '글씨를 불러오지 못했어요.'; return; }
  if (!full) { qi++; showItem(); return; }
  cur = { ...item, ...full };
  $('meta').textContent = `${full.writer} · ${{ finger: '손가락', pen: '펜', board: '전자칠판' }[full.device] || full.device}${full.motor_support ? ' · 운동 지원' : ''}`;
  play($('cv'), full.strokes, $('guide').checked ? full.ch : null, prepItemOf(full));
  if (!prepItemOf(full)) anchors(full.ch);
  updateSave();
}
$('replay').onclick = () => cur && play($('cv'), cur.strokes, $('guide').checked ? cur.ch : null, prepItemOf(cur));
$('guide').onchange = () => cur && draw($('cv'), cur.strokes, { guideCh: $('guide').checked ? cur.ch : null, prep: prepItemOf(cur) });
// 건너뛰기: 이 세트 맨 뒤로 보낸다(세트 안에 남음)
$('skip').onclick = () => { if (queue.length > 1) queue.push(queue.splice(qi, 1)[0]); showItem(); };

$('save').onclick = async () => {
  if ($('save').disabled) return;
  const item = cur; $('save').disabled = true;
  const sv = $('score').value === '' ? null : Math.max(0, Math.min(100, Math.round(Number($('score').value))));
  const issue = pick.grade === 'X' ? pick.xkind : !pick.issue ? null : pick.issue + ($('strong').checked ? '!' : '');
  const row = { attempt_id: item.id, rater: me.user_id, grade: pick.grade, score: pick.grade === 'X' ? null : sv, main_issue: issue, note: $('note').value.trim() || null };
  let saved;
  try { [saved] = await withAuth((t) => saveRating(t, row)); } catch { $('toast').textContent = '저장하지 못했어요. 인터넷을 확인해 주세요.'; updateSave(); return; }
  ratings = ratings.filter((r) => !(r.attempt_id === item.id && r.rater === me.user_id)).concat(saved || { ...row, updated_at: new Date().toISOString() });
  let msg = `저장했어요 · 앱 ${item.prep_step ? '참고 점수' : '점수'} ${item.engine_score}점(${gradeOf(item.engine_score)})`;
  try { msg += await finalize(item.id); } catch { msg += ' · 표본 칸에 넣지 못했어요(다음에 다시 시도)'; }
  $('toast').textContent = msg;
  queue.splice(qi, 1);
  // 세트를 막 끝냈으면 쉬는 화면으로
  if (setState().inSet === 0) { setStarted = false; queue = []; }
  showItem(); renderSend();
};
document.addEventListener('keydown', (e) => {
  const a = document.activeElement;
  if ($('rateView').hidden || $('work').hidden || (/INPUT|TEXTAREA/.test(a?.tagName) && a.offsetParent !== null && a.type !== 'checkbox')) return;
  const i = '12345'.indexOf(e.key); if (i >= 0) { setGrade(GRADES[i][0]); e.preventDefault(); }
  if (e.key === 'Enter' && !$('save').disabled) { e.preventDefault(); $('save').click(); }
});

// 엔진 표본 칸에 넣기: 혼자 맡은 글씨는 바로, 함께 채점은 모두 같은 등급일 때
async function finalize(id) {
  if (!isCommon(id)) {
    const r = ratings.find((x) => x.attempt_id === id && x.rater === me.user_id);
    await patchAttempt(id, attemptPatch(r, me.user_id, r.note ? `${me.display_name}: ${r.note}` : null));
    return '';
  }
  const { rows: rs } = await withAuth((t) => listRatings(t, `select=*&attempt_id=eq.${id}`));
  ratings = ratings.filter((x) => x.attempt_id !== id).concat(rs);
  if (rs.length < 2) return ' · 함께 채점: 다른 선생님을 기다려요';
  if (rs.every((x) => x.grade === rs[0].grade)) {
    const notes = [`일치: ${rs.map((x) => nameOf(x.rater)).join('·')} ${ratingName(rs[0])}`, ...rs.filter((x) => x.note).map((x) => `${nameOf(x.rater)}: ${x.note}`)].join(' / ');
    await patchAttempt(id, attemptPatch({ ...rs[0], score: rs.every((x) => x.score != null) ? Math.round(rs.reduce((a, x) => a + x.score, 0) / rs.length) : null }, me.user_id, notes));
    return ' · 다른 선생님과 등급이 같아요 ✓';
  }
  return ' · 다른 선생님과 등급이 달라요 → "서로 비교"에서 맞춰요';
}
async function patchAttempt(id, patch) {
  const [upd] = await withAuth((t) => updateAttempt(t, id, patch));
  if (upd && byId.has(id)) Object.assign(byId.get(id), upd);
}

// ---------- 엔진에 보내기 ----------
function renderSend() {
  const n = rows.filter((r) => r.dev_score != null && !r.batch_id).length;
  $('sendBtn').hidden = !n; $('sendBtn').textContent = `엔진에 보내기 (${n})`;
  $('sendBtn').title = '채점을 묶어 보내면 매일 밤 9시 51분 반영 때 엔진 표본에 들어가요';
}
$('sendBtn').onclick = async () => {
  $('sendBtn').disabled = true;
  try {
    const r = await withAuth((t) => submitBatch(t));
    for (const x of rows) if (x.dev_score != null && !x.batch_id) x.batch_id = r.batch || 'sent';
    $('toast').textContent = `${r.count}개를 보냈어요. 오늘 밤 반영돼요.`;
  } catch { $('toast').textContent = '보내지 못했어요.'; }
  $('sendBtn').disabled = false; renderSend();
};

// ---------- 서로 비교 ----------
document.querySelectorAll('.tab').forEach((t) => { t.onclick = () => openTab(t.dataset.tab); });
function openTab(tab) {
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === tab)));
  $('rateView').hidden = tab !== 'rate'; $('compareView').hidden = tab !== 'compare';
  if (tab === 'compare') renderCompare();
}
// 자세히 견주기: 나와 다른 선생님 한 분씩
const ISSUE_NAME = (c) => (c === 'NONE' ? '문제 없음' : c === 'OTHER' ? '기타' : c.startsWith('X.') ? X_KINDS[c.slice(2)] || '점수 대상 아님' : labelOf(c)?.name || c);
function renderDetail() {
  const box = $('detail'); box.replaceChildren();
  for (const o of raters.filter((r) => r.user_id !== me.user_id)) {
    const d = compareDetail(ratings, me.user_id, o.user_id, (id) => byId.get(id)?.ch);
    const sec = el('div', { className: 'panel', style: 'margin-bottom:12px' }, el('h3', { textContent: `${me.display_name} ↔ ${o.display_name} · 함께 매긴 글씨 ${d.n}개` }));
    box.append(sec);
    if (!d.n) { sec.append(el('p', { className: 'muted', textContent: '아직 둘 다 매긴 글씨가 없어요. 함께 채점 글씨가 쌓이면 여기에 나와요.' })); continue; }
    // 한 줄 요약: 카파와 엄격도
    const k = d.kappa, h = d.harsh;
    const kSay = k == null ? '—' : k >= 0.8 ? '아주 잘 맞음' : k >= 0.6 ? '잘 맞음' : k >= 0.4 ? '보통' : '기준을 맞춰야 함';
    const hSay = h == null || Math.abs(h) < 0.25 ? '두 분 기준이 비슷해요' : h > 0 ? `${o.display_name} 선생님이 평균 ${h.toFixed(1)}등급 더 엄하게 줘요` : `${me.display_name} 선생님이 평균 ${(-h).toFixed(1)}등급 더 엄하게 줘요`;
    sec.append(el('div', { className: 'stats' },
      el('div', { className: 'stat' }, el('small', { textContent: '가중 카파(우연을 뺀 일치도)' }), el('b', { textContent: k == null ? '—' : k.toFixed(2) }), el('span', { className: 'muted', textContent: `${kSay} · 0.6 이상이면 잘 맞음` })),
      el('div', { className: 'stat' }, el('small', { textContent: '누가 더 엄한가' }), el('b', { textContent: h == null ? '—' : `${h > 0 ? '+' : ''}${h.toFixed(2)}등급` }), el('span', { className: 'muted', textContent: hSay }))));
    // 등급 맞대기 표
    const t = el('table', { className: 'mx' });
    t.append(el('tr', {}, el('th', { textContent: `${me.display_name} ↓ / ${o.display_name} →` }), ...GRADE_KEYS.map((g) => el('th', { textContent: gradeName(g) }))));
    for (const g of GRADE_KEYS) {
      const rowN = GRADE_KEYS.reduce((a, h2) => a + d.matrix[g][h2], 0); if (!rowN && g === 'X') continue;
      t.append(el('tr', {}, el('th', { textContent: gradeName(g) }), ...GRADE_KEYS.map((h2) => {
        const n = d.matrix[g][h2];
        return el('td', { className: !n ? 'z' : g === h2 ? 'eq' : 'ne', textContent: n || '·' });
      })));
    }
    sec.append(el('h3', { textContent: '등급 맞대기 표 (대각선 초록 = 같은 등급, 주황 = 갈린 곳)' }), el('div', { style: 'overflow-x:auto' }, t));
    // 문제별·묶음별
    const iss = Object.entries(d.byIssue).sort((a, b) => b[1].n - a[1].n);
    sec.append(el('h3', { textContent: '가장 큰 문제별: 한 분이라도 고른 글씨 중 둘 다 고른 비율' }),
      el('div', { className: 'bars' }, ...iss.map(([c, e]) => bar(ISSUE_NAME(c), e.both, e.n))));
    sec.append(el('h3', { textContent: '글자 묶음별 등급 일치' }),
      el('div', { className: 'bars' }, ...Object.entries(d.byGroup).map(([g, e]) => bar(g, e.same, e.n))));
  }
}
function bar(label, k, n) {
  const pct = n ? Math.round((100 * k) / n) : 0;
  return el('div', { className: 'bar1' }, el('span', { textContent: label }),
    el('span', { className: 'track' }, el('span', { className: `fill ${pct >= 70 ? 'good' : pct >= 40 ? 'mid' : 'low'}`, style: `width:${pct}%` })),
    el('span', { className: 'num', textContent: `${pct}% (${k}/${n})` }));
}
async function renderCompare() {
  try { ({ rows: ratings } = await withAuth((t) => listRatings(t, 'select=*&limit=5000'))); } catch {}
  const cmp = compareRatings(ratings);
  const stat = (label, v, sub = '') => el('div', { className: 'stat' }, el('small', { textContent: label }), el('b', { textContent: v }), sub ? el('span', { className: 'muted', textContent: sub }) : '');
  $('stats').replaceChildren(
    stat('내가 매긴 글씨', `${myRatings().length}개`),
    stat('함께 매긴 글씨', `${cmp.n}개`, '나와 다른 선생님이 모두 매긴 것'),
    stat('등급이 같음', cmp.n ? `${cmp.sameGrade}%` : '—', cmp.n ? `1등급 차이까지 ${cmp.withinOne}%` : ''),
    stat('가장 큰 문제가 같음', cmp.n ? `${cmp.sameIssue}%` : '—'));
  renderDetail();
  const open = cmp.pairs.filter((p) => !p.same && !byId.get(p.attempt_id)?.dev_labeled_at);
  const box = $('disputes');
  if (!open.length) { box.replaceChildren(el('p', { className: 'muted', textContent: cmp.n ? '맞출 글씨가 없어요. 모두 같은 등급이거나 이미 맞췄어요.' : '아직 함께 매긴 글씨가 없어요.' })); return; }
  box.replaceChildren(el('p', { className: 'muted', textContent: '불러오는 중…' }));
  let strokes = [];
  try { strokes = (await withAuth((t) => listAttempts(t, `select=id,ch,prep_step,strokes,engine_score&id=in.(${open.map((p) => p.attempt_id).join(',')})`))).rows; } catch {}
  box.replaceChildren();
  for (const p of open) {
    const a = strokes.find((x) => x.id === p.attempt_id); if (!a) continue;
    const cv = el('canvas');
    const pickRow = el('div', { className: 'pick' }, ...['S', 'A', 'B', 'C', 'F', 'X.SCRIBBLE', 'X.MISTOUCH'].map((g0) => {
      const g = g0.startsWith('X.') ? 'X' : g0, kind = g0.startsWith('X.') ? g0.slice(2) : null;
      const label = kind ? X_KINDS[kind] : g;
      const b = el('button', { type: 'button', textContent: label, title: `최종: ${label}` });
      b.onclick = async () => {
        const base = p.ratings.find((r) => r.grade === g && (!kind || r.main_issue === kind)) || p.ratings.find((r) => r.grade === g) || p.ratings[0];
        const note = `합의: ${p.ratings.map((r) => `${nameOf(r.rater)} ${ratingName(r)}`).join(' · ')} → ${label}`;
        const mainIssue = kind || (base.grade === 'X' ? null : base.main_issue);
        try { await patchAttempt(p.attempt_id, attemptPatch({ ...base, grade: g, score: null, main_issue: mainIssue }, me.user_id, note)); card.remove(); renderSend(); }
        catch { b.textContent = '다시'; }
      };
      return b;
    }));
    const card = el('div', { className: 'card' }, cv, el('div', {},
      el('b', { textContent: chName(a), style: 'font-size:22px' }), el('span', { className: 'muted', textContent: `  앱 ${a.engine_score}점(${gradeOf(a.engine_score)})` }),
      el('div', { className: 'who' }, ...p.ratings.map((r) => el('div', {}, el('b', { textContent: nameOf(r.rater) }), ` ${ratingName(r)}${r.score != null ? ` (${r.score}점)` : ''}${r.grade === 'X' ? '' : ` · ${issueName(r.main_issue)}`}${r.note ? ` · “${r.note}”` : ''}`))),
      el('div', { className: 'muted', textContent: '최종 등급:' }), pickRow));
    box.append(card);
    requestAnimationFrame(() => draw(cv, a.strokes, { guideCh: a.ch, prep: prepItemOf(a) }));
  }
}

// ---------- 시작 ----------
setMode(mode);
if (session) enter(); else showLogin();
