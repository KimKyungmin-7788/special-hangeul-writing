// 쓰기 준비(선 긋기·형태 구성) 21종: 모양 데이터와 관찰값 계산. 화면은 demo/prep.js가 맡는다.
// 근거: 쓰기 준비 기술 학습 콘텐츠 인계서(05~25번). 번호·이름·순서는 인계서 그대로 둔다.
// 한글 채점 엔진(src/engine.js)과는 따로다. 획 방향을 정답으로 보지 않는다(어느 쪽에서 그어도 됨).
//
// 좌표: 인계서 SVG viewBox "-4 -4 118 58"을 높이 1로 맞춘 단위. x는 0 ~ SHEET_W(≈2.03), y는 0 ~ 1.

export const AREAS = [
  { key: 'single', name: '단일 방향 움직임' },
  { key: 'curve', name: '기본 곡선과 원' },
  { key: 'join', name: '직선 결합과 방향 전환' },
  { key: 'diag', name: '사선과 닫힌 도형' },
  { key: 'pattern', name: '연속 움직임과 복합 패턴' },
];

// id, 영역, 활동명, 목표, SVG 경로(인계서 5절). 여러 M은 한 장 안의 여러 획(따로 그어도 됨)
export const ITEMS = [
  { id: '05', area: 'single', name: '수직선', goal: '위아래 방향 조절', d: 'M25 5 V45 M55 5 V45 M85 5 V45' },
  { id: '06', area: 'single', name: '수평선', goal: '좌우 방향 조절', d: 'M8 8 H102 M8 25 H102 M8 42 H102' },
  { id: '07', area: 'single', name: '수직·수평선 혼합', goal: '움직임 방향 고르기', d: 'M15 5 V45 M35 25 H70 M95 5 V45' },
  { id: '08', area: 'curve', name: '큰 열린 곡선', goal: '부드럽게 방향 바꾸기', d: 'M8 40 Q55 -25 102 40' },
  { id: '09', area: 'curve', name: '반원', goal: '같은 굽기 유지', d: 'M8 37 A22 22 0 0 1 52 37 M60 10 A22 22 0 0 0 104 10' },
  { id: '10', area: 'curve', name: '원', goal: '시작점과 끝점 잇기', d: 'M55 4 A21 21 0 0 1 55 46 A21 21 0 0 1 55 4 Z' },
  { id: '11', area: 'join', name: '직각선', goal: '한 번 직각으로 꺾기', d: 'M12 5 V43 H45 M65 43 V5 H100' },
  { id: '12', area: 'join', name: '연결 직선', goal: '두 번 직각으로 꺾기', d: 'M10 43 V6 H45 V43 M65 6 V43 H100 V6' },
  { id: '13', area: 'join', name: 'T자형', goal: '선 중간에 다른 선 잇기', d: 'M10 6 H50 M30 6 V44 M78 5 V45 M78 25 H105' },
  { id: '14', area: 'join', name: '십자선', goal: '두 직선 엇갈리기', d: 'M55 3 V47 M33 25 H77' },
  { id: '15', area: 'diag', name: '하향 사선', goal: '왼쪽 위에서 오른쪽 아래로', d: 'M10 5 L35 45 M43 5 L68 45 M76 5 L101 45' },
  { id: '16', area: 'diag', name: '사각형', goal: '직각으로 닫힌 모양', d: 'M35 5 H75 V45 H35 Z' },
  { id: '17', area: 'diag', name: '상향 사선', goal: '왼쪽 아래에서 오른쪽 위로', d: 'M10 45 L35 5 M43 45 L68 5 M76 45 L101 5' },
  { id: '18', area: 'diag', name: 'V자·산 모양', goal: '사선 방향 바꾸기', d: 'M5 5 L28 45 L51 5 M59 45 L82 5 L105 45' },
  { id: '19', area: 'diag', name: 'X자', goal: '두 사선 엇갈리기', d: 'M35 5 L75 45 M75 5 L35 45' },
  { id: '20', area: 'diag', name: '삼각형', goal: '사선과 수평선으로 닫기', d: 'M55 3 L81 45 H29 Z' },
  { id: '21', area: 'pattern', name: '계단선', goal: '직각을 되풀이해 꺾기', d: 'M5 43 H25 V31 H45 V19 H65 V7 H105' },
  { id: '22', area: 'pattern', name: '지그재그', goal: '사선을 되풀이해 꺾기', d: 'M5 43 L18 7 L31 43 L44 7 L57 43 L70 7 L83 43 L96 7 L108 43' },
  { id: '23', area: 'pattern', name: '물결선', goal: '곡선을 이어서 조절', d: 'M5 25 Q18 -8 31 25 T57 25 T83 25 T109 25' },
  { id: '24', area: 'pattern', name: '고리 반복선', goal: '곡선 되풀이와 엇갈림', d: 'M5 40 C30 40 36 4 22 4 C6 4 12 40 42 40 C66 40 72 4 58 4 C42 4 48 40 78 40 C102 40 108 4 94 4 C78 4 84 40 108 40' },
  { id: '25', area: 'pattern', name: '소용돌이', goal: '크기와 회전 조절', d: 'M55 25 C55 19 63 19 63 25 C63 39 40 39 40 24 C40 2 80 2 80 25 C80 55 20 55 20 24' },
];
export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((it) => [it.id, it]));

// 지원 걸음(인계서 4절의 8가지를 학생 화면에서는 4걸음으로). 통로 너비·점선 간격은 선생님 설정
export const STEPS = [
  { n: 1, name: '통로 안에서', short: '통로' },
  { n: 2, name: '점선 따라', short: '점선' },
  { n: 3, name: '점 잇기', short: '점 잇기' },
  { n: 4, name: '보고 그리기', short: '보고 그리기' },
];

// 별·참고 점수가 바뀌면 올린다(한글 엔진과 같은 규칙, docs/versions.md)
export const PREP_VERSION = 'prep-0.2';
export const PREP_DATE = '2026-12-09';
// 걸음별 허용 폭(활동지 높이 기준). 통로는 선생님 설정(넓게/좁게)
export function stepTol(step, lane = 'wide') { return step === 1 ? (lane === 'narrow' ? 0.055 : 0.085) : step === 4 ? 0.11 : 0.09; }
// 서버 engine_issues에 남길 관찰 코드
export function obsCodes(o) { return [o.connected ? null : 'NOT_CONNECTED', o.stray > 0.2 ? 'STRAY' : null, o.cover < 0.85 ? 'LOW_COVER' : null, o.oneStroke === false ? 'BROKEN' : null, o.farStray ? 'FAR_STRAY' : null].filter(Boolean); }

export const VIEW = { x: -4, y: -4, w: 118, h: 58 };
export const SHEET_W = VIEW.w / VIEW.h;
const U = (x, y) => ({ x: (x - VIEW.x) / VIEW.h, y: (y - VIEW.y) / VIEW.h });

// ---------- SVG 경로 → 획(점 목록) ----------
// 데이터는 절대 좌표 명령(M L H V Q T C A Z)만 쓴다
function arcPoints(x1, y1, rx, ry, phiDeg, fa, fs, x2, y2, n = 24) {
  const phi = (phiDeg * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy, y1p = -sin * dx + cos * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const co = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2, cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const out = [];
  for (let i = 1; i <= n; i++) {
    const t = t1 + (dt * i) / n;
    out.push([cos * rx * Math.cos(t) - sin * ry * Math.sin(t) + cx, sin * rx * Math.cos(t) + cos * ry * Math.sin(t) + cy]);
  }
  return out;
}
export function parsePath(d) {
  const tok = d.match(/[MLHVQTCAZ]|-?\d*\.?\d+/g);
  const strokes = []; let cur = null, x = 0, y = 0, sx = 0, sy = 0, cmd = null, lastCtl = null, i = 0;
  const num = () => Number(tok[i++]);
  const push = (px, py) => { cur.pts.push([px, py]); x = px; y = py; };
  while (i < tok.length) {
    if (/[A-Z]/.test(tok[i])) cmd = tok[i++];
    if (cmd === 'M') { cur = { pts: [], closed: false }; strokes.push(cur); x = num(); y = num(); sx = x; sy = y; cur.pts.push([x, y]); lastCtl = null; cmd = 'L'; continue; }
    if (cmd === 'L') { push(num(), num()); lastCtl = null; }
    else if (cmd === 'H') { push(num(), y); lastCtl = null; }
    else if (cmd === 'V') { push(x, num()); lastCtl = null; }
    else if (cmd === 'Q' || cmd === 'T') {
      const [qx, qy] = cmd === 'Q' ? [num(), num()] : lastCtl ? [2 * x - lastCtl[0], 2 * y - lastCtl[1]] : [x, y];
      const ex = num(), ey = num(), x0 = x, y0 = y;
      for (let k = 1; k <= 20; k++) { const t = k / 20, a = (1 - t) ** 2, b = 2 * (1 - t) * t, c = t * t; push(a * x0 + b * qx + c * ex, a * y0 + b * qy + c * ey); }
      lastCtl = [qx, qy];
    } else if (cmd === 'C') {
      const c1x = num(), c1y = num(), c2x = num(), c2y = num(), ex = num(), ey = num(), x0 = x, y0 = y;
      for (let k = 1; k <= 24; k++) { const t = k / 24, m = 1 - t; push(m ** 3 * x0 + 3 * m * m * t * c1x + 3 * m * t * t * c2x + t ** 3 * ex, m ** 3 * y0 + 3 * m * m * t * c1y + 3 * m * t * t * c2y + t ** 3 * ey); }
      lastCtl = null;
    } else if (cmd === 'A') {
      const rx = num(), ry = num(), rot = num(), fa = num(), fs = num(), ex = num(), ey = num();
      for (const [px, py] of arcPoints(x, y, rx, ry, rot, fa, fs, ex, ey)) push(px, py);
      lastCtl = null;
    } else if (cmd === 'Z') { cur.closed = true; if (x !== sx || y !== sy) push(sx, sy); cmd = null; }
    else throw new Error(`지원하지 않는 경로 명령: ${cmd}`);
  }
  return strokes.map((s) => {
    const pts = s.pts.map(([px, py]) => U(px, py));
    const a = pts[0], b = pts[pts.length - 1];
    return { pts, closed: s.closed || Math.hypot(a.x - b.x, a.y - b.y) < 0.02 };
  });
}

// 일정 간격으로 다시 찍기
export function resample(pts, step = 0.01) {
  const out = [{ ...pts[0] }]; let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    let px = pts[i - 1].x, py = pts[i - 1].y; const qx = pts[i].x, qy = pts[i].y;
    let seg = Math.hypot(qx - px, qy - py);
    while (acc + seg >= step) { const t = (step - acc) / seg; px += (qx - px) * t; py += (qy - py) * t; out.push({ x: px, y: py }); seg = Math.hypot(qx - px, qy - py); acc = 0; }
    acc += seg;
  }
  const last = pts[pts.length - 1], o = out[out.length - 1];
  if (Math.hypot(last.x - o.x, last.y - o.y) > step * 0.3) out.push({ ...last });
  return out;
}
const length = (pts) => pts.slice(1).reduce((a, p, i) => a + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);

// 점 잇기용 주요 지점: 끝점, 꺾이는 곳(35° 넘게), 사이가 너무 멀면 중간 점을 더함
export function keyPoints(stroke, maxGap = 0.16) {
  const r = resample(stroke.pts, 0.01);
  const idx = [0];
  for (let i = 3; i < r.length - 3; i++) {
    const a = Math.atan2(r[i].y - r[i - 3].y, r[i].x - r[i - 3].x), b = Math.atan2(r[i + 3].y - r[i].y, r[i + 3].x - r[i].x);
    let d = Math.abs(b - a); if (d > Math.PI) d = 2 * Math.PI - d;
    if (d > 0.6 && i - idx[idx.length - 1] > 6) idx.push(i);
  }
  if (!stroke.closed) idx.push(r.length - 1);
  const out = [];
  const step = Math.round(maxGap / 0.01);
  for (let k = 0; k < idx.length; k++) {
    out.push(r[idx[k]]);
    const next = k + 1 < idx.length ? idx[k + 1] : stroke.closed ? r.length - 1 : null;
    if (next == null) continue;
    const gap = next - idx[k];
    const parts = Math.ceil(gap / step);
    for (let j = 1; j < parts; j++) out.push(r[idx[k] + Math.round((gap * j) / parts)]);
  }
  return out;
}

// ---------- 관찰값과 별 ----------
// 인계서 6절의 관찰 축: 형태 정확성(덮은 비율), 경로 이탈, 연결성(끝점·닫힘), 독립성(걸음)
// 별 기준은 임시값이다. 쌓이는 기록을 보고 정한다(인계서: 평가 기준은 아직 확정하지 않음)
export const STAR_RULES = { three: { cover: 0.85, stray: 0.2 }, two: { cover: 0.6, stray: 0.4 } };
const nearest = (p, pts) => { let m = Infinity; for (const q of pts) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < m) m = d; } return m; };

// 한 번에 긋기(2026-12-09 운영자 결정): 정답 획마다 '쓴 획 하나'가 그 획을 거의 다 덮어야 한다. 끊어 이어 그리면 별 1개
export const ONE_STROKE_COVER = 0.8;
// 크게 벗어남: 쓴 선의 한 점이라도 정답 선에서 허용 폭의 2배보다 멀면 별 1개(벗어난 비율이 작아도)
export const FAR_STRAY_TOL = 2;

export function observe(item, userStrokes, { tol = 0.09, step = 1, align = false } = {}) {
  const target = parsePath(item.d);
  const T = target.map((s) => resample(s.pts, 0.01));
  let lines = userStrokes.filter((s) => s.length > 1 && length(s) >= 0.02).map((s) => resample(s, 0.01)); // 잘못 찍힌 점은 뺀다
  if (align && lines.length) lines = alignStrokes(lines, T.flat());
  const ink = lines.flat();
  if (!ink.length) return { stars: 0, cover: 0, stray: 1, connected: false, oneStroke: false, farStray: false, step, perStroke: target.map(() => ({ cover: 0, ends: false, single: 0 })), score: 0 };
  const perStroke = T.map((pts, k) => {
    const cover = pts.filter((p) => nearest(p, ink) <= tol).length / pts.length;
    const ends = target[k].closed
      ? pts.slice(0, Math.max(2, Math.round(pts.length * 0.06))).concat(pts.slice(-Math.max(2, Math.round(pts.length * 0.06)))).every((p) => nearest(p, ink) <= tol * 1.2)
      : nearest(pts[0], ink) <= tol * 1.2 && nearest(pts[pts.length - 1], ink) <= tol * 1.2;
    // 쓴 획 하나가 이 정답 획을 덮은 비율 중 가장 큰 값
    const single = Math.max(...lines.map((l) => pts.filter((p) => nearest(p, l) <= tol).length / pts.length));
    return { cover, ends, single };
  });
  const allT = T.flat();
  const cover = allT.filter((p) => nearest(p, ink) <= tol).length / allT.length;
  const dist = ink.map((p) => nearest(p, allT));
  const stray = dist.filter((d) => d > tol).length / ink.length;
  const connected = perStroke.every((s) => s.ends);
  const oneStroke = perStroke.every((s) => s.single >= ONE_STROKE_COVER);
  const farStray = Math.max(...dist) > tol * FAR_STRAY_TOL;
  const R = STAR_RULES;
  let stars = cover >= R.three.cover && stray <= R.three.stray && connected ? 3 : cover >= R.two.cover && stray <= R.two.stray ? 2 : 1;
  let score = Math.round(100 * (0.6 * cover + 0.4 * (1 - stray)));
  if (!oneStroke || farStray) { stars = 1; score = Math.round(score / 2); } // 끊어 그렸거나 크게 벗어나면 별 1개, 참고 점수 절반
  return { stars, cover, stray, connected, oneStroke, farStray, step, perStroke, score };
}

export function sayFor(item, o) {
  const closed = parsePath(item.d).some((s) => s.closed);
  if (o.stars === 3) return closed ? '잘 닫았어요! 멋져요.' : '끝까지 잘 이었어요!';
  if (o.stars === 0) return '선을 그려 봐요.';
  if (!o.oneStroke && o.cover >= 0.6) return '펜을 떼지 말고 한 번에 쭉 그려요.';
  if (o.farStray) return '시범처럼 선을 따라 그려요.';
  if (!o.connected && o.cover >= 0.6) return closed ? '처음 자리까지 돌아와서 닫아요.' : '끝점까지 닿게 그려요.';
  if (o.stray > 0.4) return '선을 따라 천천히 그려요.';
  if (o.cover < 0.6) return '모양을 끝까지 이어 그려요.';
  return '조금만 더 선을 따라 그려요.';
}

// ---------- 과정 관찰값(기록만: 별에는 아직 쓰지 않는다) ----------
// 연구 정리(2026-12-06)의 기록 지표: 완료 시간, 시작·끝점 정확도, 도움 단계, 그리고 운동 조절(끊김·흔들림·속도·꺾임).
// 서버에는 획마다 [x, y, 시각(ms, 첫 획 시작부터)]이 이미 저장되므로, 이 값들은 언제든 다시 계산할 수 있다.
// 교사 채점이 쌓이면 이 값과 교사 평가 항목을 견주어 기준을 정한다(그 전에는 점수·별을 바꾸지 않는다).

// 꺾이는 곳(35°보다 크게 방향이 바뀌는 곳). keyPoints와 같은 기준
function cornersOf(stroke) {
  const r = resample(stroke.pts, 0.01), out = [];
  let last = 0;
  for (let i = 3; i < r.length - 3; i++) {
    const a = Math.atan2(r[i].y - r[i - 3].y, r[i].x - r[i - 3].x), b = Math.atan2(r[i + 3].y - r[i].y, r[i + 3].x - r[i].x);
    let d = Math.abs(b - a); if (d > Math.PI) d = 2 * Math.PI - d;
    if (d > 0.6 && i - last > 6) { out.push(r[i]); last = i; }
  }
  return out;
}

// 보고 그리기: 쓴 선의 테두리를 모양의 테두리에 맞추는 변환(획 구조와 시각은 그대로 둔다)
function alignStrokes(strokes, T) {
  const flat = strokes.flat();
  const box = (pts) => { const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
  const a = box(flat), b = box(T);
  const k = Math.max(b.x1 - b.x0, b.y1 - b.y0) / Math.max(a.x1 - a.x0, a.y1 - a.y0, 1e-6);
  const ax = (a.x0 + a.x1) / 2, ay = (a.y0 + a.y1) / 2, bx = (b.x0 + b.x1) / 2, by = (b.y0 + b.y1) / 2;
  return strokes.map((s) => s.map((p) => ({ ...p, x: bx + (p.x - ax) * k, y: by + (p.y - ay) * k })));
}

// 이동 평균으로 매끈하게 한 선(흔들림을 재는 기준)
function smoothLen(pts) {
  const r = resample(pts, 0.01);
  if (r.length < 7) return length(r);
  // 양 끝 3점은 그대로 둔다(끝에서 창이 잘리면 선이 안쪽으로 끌려 짧아져 흔들림으로 잘못 잡힌다)
  const s = r.map((p, i) => {
    if (i < 3 || i > r.length - 4) return p;
    const w = r.slice(i - 3, i + 4);
    return { x: w.reduce((a, p) => a + p.x, 0) / w.length, y: w.reduce((a, p) => a + p.y, 0) / w.length };
  });
  return length(s);
}

/**
 * 한 장을 그린 과정의 관찰값. 점은 {x, y, t?}(t: ms, 첫 획 시작부터). 시각이 없으면 시간 값은 null.
 * 거리는 활동지 높이 단위, 속도는 높이/초.
 */
export function motion(item, userStrokes, { align = false } = {}) {
  const target = parsePath(item.d);
  const T = target.map((s) => resample(s.pts, 0.01));
  let strokes = userStrokes.filter((s) => s.length > 1 && length(s) >= 0.02); // 잘못 찍힌 점은 뺀다
  if (!strokes.length) return null;
  if (align) strokes = alignStrokes(strokes, T.flat());
  const ink = strokes.flatMap((s) => resample(s, 0.01)), allT = T.flat();
  const hasTime = strokes.every((s) => s.every((p) => Number.isFinite(p.t)));

  // 시작·끝점: 정답 획의 끝점마다 가장 가까운 '쓴 획의 끝점'까지 거리(방향은 따지지 않음). 닫힌 모양은 끝점이 없어 뺀다
  const userEnds = strokes.flatMap((s) => [s[0], s[s.length - 1]]);
  const targetEnds = target.filter((s) => !s.closed).flatMap((s) => [s.pts[0], s.pts[s.pts.length - 1]]);
  const endErrs = targetEnds.map((p) => nearest(p, userEnds));
  // 꺾이는 곳: 정답 꼭짓점에서 쓴 선까지 거리(둥글게 돌면 커진다)
  const corners = target.flatMap(cornersOf);
  const cornerErrs = corners.map((p) => nearest(p, ink));
  // 흔들림: 쓴 선 길이 ÷ 매끈하게 한 선 길이 − 1 (곧고 고르면 0에 가깝다)
  //   꺾임이 많은 모양은 바르게 그려도 매끈하게 하면 꼭짓점이 깎여 값이 생기므로, 정답 모양의 값을 빼서 활동끼리 견줄 수 있게 한다
  const rawLen = strokes.reduce((a, s) => a + length(s), 0), smLen = strokes.reduce((a, s) => a + smoothLen(s), 0);
  const baseRatio = target.reduce((a, s) => a + length(s.pts), 0) / target.reduce((a, s) => a + smoothLen(s.pts), 0);

  const m = {
    strokes: strokes.length,
    extraLifts: Math.max(0, strokes.length - target.length), // 정답 획보다 더 끊어 그은 횟수
    endpointErr: endErrs.length ? endErrs.reduce((a, v) => a + v, 0) / endErrs.length : null,
    endpointMax: endErrs.length ? Math.max(...endErrs) : null,
    cornerErr: cornerErrs.length ? cornerErrs.reduce((a, v) => a + v, 0) / cornerErrs.length : null,
    jitter: smLen > 0 ? Math.max(0, rawLen / smLen - baseRatio) : 0,
    // 흔들림(잔떨림)과 달리 크게 휘어 길에서 멀어진 정도: 쓴 선에서 정답 선까지 거리의 평균·최대(활동지 높이 단위)
    devMean: ink.reduce((a, p) => a + nearest(p, allT), 0) / ink.length,
    devMax: Math.max(...ink.map((p) => nearest(p, allT))),
    durationMs: null, drawMs: null, pauseMs: null, speed: null, speedCV: null, cornerDwellMs: null,
  };
  if (!hasTime) return m;

  const t0 = strokes[0][0].t, tEnd = strokes[strokes.length - 1].at(-1).t;
  m.durationMs = tEnd - t0;
  m.drawMs = strokes.reduce((a, s) => a + (s.at(-1).t - s[0].t), 0);
  m.pauseMs = Math.max(0, m.durationMs - m.drawMs); // 펜을 들고 있던 시간
  // 속도: 40ms 넘게 모은 구간마다 잰 속도의 평균과 고르기(변동계수: 작을수록 일정)
  const v = [];
  for (const s of strokes) {
    let d = 0, from = s[0];
    for (let i = 1; i < s.length; i++) {
      d += Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y);
      const dt = s[i].t - from.t;
      if (dt >= 40) { v.push((d / dt) * 1000); d = 0; from = s[i]; }
    }
  }
  if (v.length) {
    const mean = v.reduce((a, x) => a + x, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, x) => a + (x - mean) ** 2, 0) / v.length);
    m.speed = mean; m.speedCV = mean > 0 ? sd / mean : null;
  }
  // 꺾이는 곳에서 머문 시간: 꼭짓점 반경 0.06 안에 펜이 있던 시간의 평균
  if (corners.length) {
    const dwell = corners.map((c) => {
      let ms = 0;
      for (const s of strokes) for (let i = 1; i < s.length; i++) {
        if (Math.hypot(s[i].x - c.x, s[i].y - c.y) <= 0.06 && Math.hypot(s[i - 1].x - c.x, s[i - 1].y - c.y) <= 0.06) ms += s[i].t - s[i - 1].t;
      }
      return ms;
    });
    m.cornerDwellMs = dwell.reduce((a, x) => a + x, 0) / dwell.length;
  }
  return m;
}

// ---------- 교사 평가 항목(쓰기 준비용) ----------
// 한글 평가 항목(src/labels.js)과 따로 둔다. 서버 dev_issues에 이 코드로 저장한다(점수 대상 아님은 한글과 같은 EXCLUDE 코드).
export const PREP_GROUPS = [
  { key: 'form', name: '모양 따라가기', note: '시각-운동 통합' },
  { key: 'motor', name: '움직임 조절', note: '운동 조절' },
];
export const PREP_LABELS = [
  { code: 'P_ENDS', name: '끝점 못 닿음', group: 'form', def: '시작점이나 끝점까지 잇지 못했다', measure: 'endpointErr' },
  { code: 'P_STRAY', name: '벗어남', group: 'form', def: '통로·선을 따라가지 못하고 벗어났다', measure: 'stray' },
  { code: 'P_PARTIAL', name: '덜 그림', group: 'form', def: '모양의 일부를 빠뜨렸다', measure: 'cover' },
  { code: 'P_OPEN', name: '닫지 못함', group: 'form', def: '원·사각형·삼각형을 닫지 못했다', measure: 'connected' },
  { code: 'P_PROPORTION', name: '크기·비율 다름', group: 'form', def: '보고 그리기에서 모양이 찌그러지거나 크기가 다르다', measure: null },
  { code: 'P_CORNER', name: '모서리 둥글림', group: 'motor', def: '직각·꺾이는 곳을 둥글게 돌았다', measure: 'cornerErr' },
  { code: 'P_WOBBLY', name: '흔들림', group: 'motor', def: '선이 지글지글 흔들린다', measure: 'jitter' },
  { code: 'P_BROKEN', name: '자주 끊김', group: 'motor', def: '한 선을 여러 번 끊어 그었다', measure: 'extraLifts' },
];
export const PREP_LABEL_BY_CODE = Object.fromEntries(PREP_LABELS.map((l) => [l.code, l]));

// 앱이 지금 기준으로 짚을 수 있는 항목(별 계산에 쓰는 값만). 모서리·흔들림은 기준이 정해지기 전이라 짚지 않는다. 끊김은 prep-0.2부터 별에 들어가 짚는다
export function prepAppLabels(item, o) {
  if (!o || o.stars === 0) return [];
  const closed = parsePath(item.d).some((s) => s.closed);
  const out = [];
  if (!o.connected) out.push(closed ? 'P_OPEN' : 'P_ENDS');
  if (o.stray > STAR_RULES.three.stray || o.farStray) out.push('P_STRAY');
  if (o.cover < STAR_RULES.three.cover) out.push('P_PARTIAL');
  if (o.oneStroke === false) out.push('P_BROKEN');
  return out;
}

// ---------- 여러 번을 묶어 걸음 정하기 (숙달 기준) ----------
// 연구 정리의 '5회 중 4회' 숙달 기준과 '실패가 반복되면 한 걸음 되돌리기'.
// stars: 이 활동·이 걸음에 들어온 뒤 받은 별(오래된 것부터). 걸음을 옮기면 새로 센다.
export const MASTERY = { window: 5, need: 4, failRun: 3 };
export function stepDecision(stars, { once = false } = {}) {
  if (!stars.length) return 'stay';
  const pass = once ? stars.at(-1) === 3 : stars.slice(-MASTERY.window).filter((s) => s === 3).length >= MASTERY.need;
  if (pass) return 'up';
  if (stars.length >= MASTERY.failRun && stars.slice(-MASTERY.failRun).every((s) => s === 1)) return 'down';
  return 'stay';
}
// 교사 진행 보기: 성공(별 3개) 여부 목록에서 '5번 중 4번'을 한 번이라도 넘었는지
export function everMastered(ok) {
  for (let i = MASTERY.need - 1; i < ok.length; i++) if (ok.slice(Math.max(0, i - MASTERY.window + 1), i + 1).filter(Boolean).length >= MASTERY.need) return true;
  return false;
}
