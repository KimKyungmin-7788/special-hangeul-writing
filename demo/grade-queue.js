// 교사 채점(/grade)의 '오늘 채점할 글씨' 고르기. 화면 없이 계산만 해서 검사(test)에서도 쓴다.
//  - 나눠 맡기: 글씨 id로 정해진다(서버 저장 없이 두 교사가 같은 결과를 얻음).
//    5개 중 1개는 '함께 채점'(모든 교사가 매겨 서로 비교), 나머지는 교사 한 명에게 돌아간다.
//  - 고르는 순서: 표본이 모자란 글자 → 표본이 없는 점수대 → C·F 점수대(2단계에 가장 모자람) → 함께 채점.
//    표본을 채운('충분') 글자는 모자란 글자 후보가 다 떨어진 뒤에만 낸다.
//    한 학생의 같은 글자는 처음 쓴 것과 마지막 쓴 것만, 한 학생·한 칸에 몰리지 않게 고른다.
import { listChars } from '../src/engine.js';
import { tally, BANDS, TARGET_PER_CHAR } from './dev-status.js';
import { ITEM_BY_ID, AREAS } from '../src/prewrite.js';

export const COMMON_EVERY = 5;
export const SET_SIZE = 20;   // 한 세트
export const DAILY_SETS = 3;  // 하루 기본 세트 수(더 할 수 있음)
export const GRADE_REP = { S: 95, A: 85, B: 75, C: 65, F: 30 };
export const gradeOf = (v) => (v >= 90 ? 'S' : v >= 80 ? 'A' : v >= 70 ? 'B' : v >= 60 ? 'C' : 'F');
const hashInt = (id) => parseInt(String(id).replace(/-/g, '').slice(0, 8), 16) || 0;
export const isCommon = (id) => hashInt(id) % COMMON_EVERY === 0;
// raters: [{ user_id, display_name }] 이름 순
export const ownerOf = (id, raters) => (raters.length ? raters[Math.floor(hashInt(id) / COMMON_EVERY) % raters.length].user_id : null);
export const mineToRate = (id, me, raters) => isCommon(id) || ownerOf(id, raters) === me;

const CHARS = new Set([...listChars('consonant'), ...listChars('vowel'), ...listChars('syllable'), ...listChars('syllableH')]);

// rows: 글씨 전체 [{ id, ch, writer, engine_score, dev_score, dev_labeled_at, created_at }]
// ratedByMe: 내가 이미 매긴 글씨 id(Set), ratedByOthers: 다른 교사가 매겨 내 차례를 기다리는 함께 채점 id(Set, 모르면 빈 Set)
// exclude: 이미 다른 세트에 들어간 id(Set)
export function buildQueue({ rows, me, raters, ratedByMe, ratedByOthers = new Set(), exclude = new Set(), size = SET_SIZE }) {
  const t = tally(rows);
  const samples = (ch) => BANDS.reduce((a, b) => a + (t[ch]?.[b]?.server || 0) + (t[ch]?.[b]?.local || 0), 0);
  const need = {}; for (const ch of CHARS) need[ch] = Math.max(0, TARGET_PER_CHAR - samples(ch));
  const cellHas = (ch, b) => (t[ch]?.[b]?.server || 0) + (t[ch]?.[b]?.local || 0);

  // 후보: 채점 전, 내 몫, 아직 내가 안 매김. 한 학생의 같은 글자는 처음·마지막만
  const groups = new Map();
  for (const r of rows) {
    if (r.dev_labeled_at || r.engine_score == null || !CHARS.has(r.ch) || ratedByMe.has(r.id) || exclude.has(r.id) || !mineToRate(r.id, me, raters)) continue;
    const k = `${r.writer}|${r.ch}`;
    (groups.get(k) || groups.set(k, []).get(k)).push(r);
  }
  const cands = [];
  for (const g of groups.values()) {
    g.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id)));
    cands.push(g[0]); if (g.length > 1) cands.push(g.at(-1));
  }

  const picked = [], fromWriter = {}, fromCell = {};
  const taken = new Set();
  const why = (r, band) => {
    if (ratedByOthers.has(r.id)) return '다른 선생님이 매긴 함께 채점';
    if (need[r.ch] > 0) return `표본 모자란 글자(${samples(r.ch)}/${TARGET_PER_CHAR})`;
    if (samples(r.ch) >= TARGET_PER_CHAR) return '충분한 글자(여유분)';
    if (!cellHas(r.ch, band)) return '표본 없는 점수대';
    if (band === 'C' || band === 'F') return '모자란 등급(C·F)';
    return isCommon(r.id) ? '함께 채점' : '고르게 모으기';
  };
  while (picked.length < size) {
    let best = null, bestScore = -Infinity;
    // 모자란 글자 후보가 남아 있으면 충분한 글자는 건너뛴다
    const needLeft = cands.some((r) => !taken.has(r.id) && (need[r.ch] > 0 || ratedByOthers.has(r.id)));
    for (const r of cands) {
      if (taken.has(r.id)) continue;
      if (needLeft && need[r.ch] === 0 && !ratedByOthers.has(r.id)) continue;
      const band = gradeOf(r.engine_score), cell = `${r.ch}|${band}`;
      const s = (ratedByOthers.has(r.id) ? 200 : 0) + (need[r.ch] > 0 ? 100 + need[r.ch] : 0) + (cellHas(r.ch, band) ? 0 : 30)
        + (band === 'C' || band === 'F' ? 10 : 0) + (isCommon(r.id) ? 5 : 0)
        - 15 * (fromWriter[r.writer] || 0) - 20 * (fromCell[cell] || 0);
      if (s > bestScore || (s === bestScore && String(r.id) < String(best.id))) { best = r; bestScore = s; }
    }
    if (!best) break;
    const band = gradeOf(best.engine_score);
    picked.push({ ...best, band, reason: why(best, band), common: isCommon(best.id) });
    taken.add(best.id);
    if (need[best.ch] > 0) need[best.ch]--;
    fromWriter[best.writer] = (fromWriter[best.writer] || 0) + 1;
    fromCell[`${best.ch}|${band}`] = (fromCell[`${best.ch}|${band}`] || 0) + 1;
  }
  const left = [...listChars('consonant'), ...listChars('vowel'), ...listChars('syllable')].reduce((a, ch) => a + Math.max(0, TARGET_PER_CHAR - samples(ch)), 0);
  return { picked, candidates: cands.length, leftToTarget: left };
}

// ---------- 쓰기 준비 세트 ----------
// 영역(5개)마다 PREP_TARGET_PER_AREA개까지 교사 채점을 고르게 모은다(별 기준을 다시 정할 근거).
// 한 학생의 같은 활동·걸음은 처음·마지막만, 한 학생·한 활동 걸음·한 영역에 몰리지 않게 고른다.
export const PREP_TARGET_PER_AREA = 20;
export const prepItemOf = (r) => (r && r.prep_step && /^P\d\d$/.test(r.ch) ? ITEM_BY_ID[r.ch.slice(1)] || null : null);
export function buildPrepQueue({ rows, me, raters, ratedByMe, ratedByOthers = new Set(), exclude = new Set(), size = SET_SIZE }) {
  const have = Object.fromEntries(AREAS.map((a) => [a.key, 0]));
  for (const r of rows) { const it = prepItemOf(r); if (it && r.dev_labeled_at && r.dev_score != null) have[it.area]++; }
  const need = Object.fromEntries(AREAS.map((a) => [a.key, Math.max(0, PREP_TARGET_PER_AREA - have[a.key])]));
  const leftToTarget = Object.values(need).reduce((a, b) => a + b, 0);
  const groups = new Map();
  for (const r of rows) {
    const it = prepItemOf(r);
    if (!it || r.dev_labeled_at || r.engine_score == null || ratedByMe.has(r.id) || exclude.has(r.id) || !mineToRate(r.id, me, raters)) continue;
    const k = `${r.writer}|${r.ch}|${r.prep_step}`;
    (groups.get(k) || groups.set(k, []).get(k)).push(r);
  }
  const cands = [];
  for (const g of groups.values()) {
    g.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id)));
    cands.push(g[0]); if (g.length > 1) cands.push(g.at(-1));
  }
  const picked = [], taken = new Set(), fromWriter = {}, fromCell = {}, fromArea = {};
  const areaName = Object.fromEntries(AREAS.map((a) => [a.key, a.name]));
  while (picked.length < size) {
    let best = null, bestScore = -Infinity;
    for (const r of cands) {
      if (taken.has(r.id)) continue;
      const a = prepItemOf(r).area, cell = `${r.ch}|${r.prep_step}`;
      const s = (ratedByOthers.has(r.id) ? 200 : 0) + (need[a] > 0 ? 100 + need[a] : 0) + (isCommon(r.id) ? 5 : 0)
        - 15 * (fromWriter[r.writer] || 0) - 20 * (fromCell[cell] || 0) - 8 * (fromArea[a] || 0);
      if (s > bestScore || (s === bestScore && String(r.id) < String(best.id))) { best = r; bestScore = s; }
    }
    if (!best) break;
    const a = prepItemOf(best).area;
    const reason = ratedByOthers.has(best.id) ? '다른 선생님이 매긴 함께 채점' : need[a] > 0 ? `모자란 영역(${areaName[a]} ${have[a]}/${PREP_TARGET_PER_AREA})` : '고르게 모으기';
    picked.push({ ...best, band: gradeOf(best.engine_score), reason, common: isCommon(best.id) });
    taken.add(best.id);
    if (need[a] > 0) need[a]--;
    fromWriter[best.writer] = (fromWriter[best.writer] || 0) + 1;
    fromCell[`${best.ch}|${best.prep_step}`] = (fromCell[`${best.ch}|${best.prep_step}`] || 0) + 1;
    fromArea[a] = (fromArea[a] || 0) + 1;
  }
  return { picked, candidates: cands.length, leftToTarget };
}

// 두 교사 이상이 매긴 글씨를 비교한다. ratings: hw_ratings 줄들
const ORDER = { S: 0, A: 1, B: 2, C: 3, F: 4 };
export function compareRatings(ratings) {
  const by = new Map();
  for (const r of ratings) (by.get(r.attempt_id) || by.set(r.attempt_id, []).get(r.attempt_id)).push(r);
  const pairs = [...by.entries()].filter(([, rs]) => rs.length >= 2).map(([id, rs]) => {
    const gs = rs.map((r) => r.grade);
    const same = gs.every((g) => g === gs[0]);
    const graded = gs.filter((g) => g in ORDER).map((g) => ORDER[g]);
    const spread = graded.length === gs.length ? Math.max(...graded) - Math.min(...graded) : null;
    const iss = rs.map((r) => (r.main_issue || '').replace('!', ''));
    return { attempt_id: id, ratings: rs, same, spread, issueSame: iss.every((x) => x === iss[0]) };
  });
  const n = pairs.length, pct = (k) => (n ? Math.round((100 * k) / n) : null);
  return {
    pairs, n,
    sameGrade: pct(pairs.filter((p) => p.same).length),
    withinOne: pct(pairs.filter((p) => p.same || (p.spread != null && p.spread <= 1)).length),
    sameIssue: pct(pairs.filter((p) => p.issueSame).length),
  };
}

// 교사 채점 → 엔진 표본 칸(hw_attempts.dev_*). 함께 채점에서 등급이 같으면 첫 줄 기준으로 합친다
//  grade 'X' = 점수 대상 아님, main_issue가 그 까닭(SCRIBBLE 낙서 · MISTOUCH 잘못 찍힘) → 'EXCLUDE.SCRIBBLE'
//  main_issue 'OTHER' = 맞는 항목이 없어 메모에 적음 → 평가 항목은 '표시 안 함'(null)
export const X_KINDS = { SCRIBBLE: '낙서', MISTOUCH: '잘못 찍힘' };
export function attemptPatch(rating, uid, note = null) {
  const ex = rating.grade === 'X';
  const issue = rating.main_issue || null;
  const other = issue === 'OTHER';
  return {
    dev_score: ex ? null : rating.score ?? GRADE_REP[rating.grade],
    dev_grade: ex ? null : rating.score != null ? gradeOf(rating.score) : rating.grade,
    dev_exact: ex ? null : rating.score != null,
    dev_issues: ex ? [issue in X_KINDS ? `EXCLUDE.${issue}` : 'EXCLUDE'] : other ? null : issue ? [issue] : [],
    dev_feedback: ex || !issue || other || issue.startsWith('P_') ? null : issue.replace('!', ''), // 쓰기 준비 항목은 한글 피드백 학습에 넣지 않음
    dev_feedback_text: null,
    dev_note: note ?? rating.note ?? null,
    dev_labeled_at: new Date().toISOString(), dev_by: uid, batch_id: null,
  };
}

// 나와 다른 교사 한 명을 자세히 견준다. ratings: 보이는 hw_ratings 줄, chOf(id) → 글자
export const GRADE_KEYS = ['S', 'A', 'B', 'C', 'F', 'X'];
const GROUP_OF = {};
for (const [g, name] of [['consonant', '자음'], ['vowel', '모음'], ['syllable', '가나다'], ['syllableH', '고구그']]) for (const ch of listChars(g)) GROUP_OF[ch] = name;
export function compareDetail(ratings, me, other, chOf = () => null) {
  const by = new Map();
  for (const r of ratings) if (r.rater === me || r.rater === other) (by.get(r.attempt_id) || by.set(r.attempt_id, {}).get(r.attempt_id))[r.rater === me ? 'a' : 'b'] = r;
  const pairs = [...by.entries()].filter(([, p]) => p.a && p.b).map(([id, p]) => ({ id, a: p.a, b: p.b, ch: chOf(id) }));
  // 등급 맞대기 표: matrix[내 등급][상대 등급]
  const matrix = Object.fromEntries(GRADE_KEYS.map((g) => [g, Object.fromEntries(GRADE_KEYS.map((h) => [h, 0]))]));
  for (const p of pairs) matrix[p.a.grade][p.b.grade]++;
  // 엄격도: 상대가 나보다 평균 몇 등급 낮게(+) 주는가
  const graded = pairs.filter((p) => p.a.grade in ORDER && p.b.grade in ORDER);
  const harsh = graded.length ? graded.reduce((s, p) => s + ORDER[p.b.grade] - ORDER[p.a.grade], 0) / graded.length : null;
  // 가중 카파(제곱 가중, S~F 다섯 등급)
  let kappa = null;
  if (graded.length >= 2) {
    const k = 5, N = graded.length, O = Array.from({ length: k }, () => Array(k).fill(0));
    for (const p of graded) O[ORDER[p.a.grade]][ORDER[p.b.grade]]++;
    const row = O.map((r) => r.reduce((x, y) => x + y, 0)), col = O[0].map((_, j) => O.reduce((x, r) => x + r[j], 0));
    let num = 0, den = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const w = ((i - j) ** 2) / ((k - 1) ** 2); num += w * O[i][j]; den += w * (row[i] * col[j]) / N; }
    kappa = den ? 1 - num / den : 1;
  }
  // 문제별: 둘 중 한 명이라도 고른 글씨에서 둘 다 고른 비율
  const iss = (r) => (r.grade === 'X' ? `X.${r.main_issue || ''}` : (r.main_issue || 'NONE').replace('!', ''));
  const byIssue = {};
  for (const p of pairs) for (const c of new Set([iss(p.a), iss(p.b)])) { const e = (byIssue[c] ||= { n: 0, both: 0 }); e.n++; if (iss(p.a) === iss(p.b)) e.both++; }
  // 글자 묶음별 등급 일치
  const byGroup = {};
  for (const p of pairs) { const g = GROUP_OF[p.ch] || (/^P\d\d$/.test(p.ch || '') ? '쓰기 준비' : '기타'); const e = (byGroup[g] ||= { n: 0, same: 0 }); e.n++; if (p.a.grade === p.b.grade) e.same++; }
  return { n: pairs.length, matrix, harsh, kappa, byIssue, byGroup };
}
