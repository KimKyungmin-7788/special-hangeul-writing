// 교사 채점(/grade)의 '오늘 채점할 글씨' 고르기. 화면 없이 계산만 해서 검사(test)에서도 쓴다.
//  - 나눠 맡기: 글씨 id로 정해진다(서버 저장 없이 두 교사가 같은 결과를 얻음).
//    5개 중 1개는 '함께 채점'(모든 교사가 매겨 서로 비교), 나머지는 교사 한 명에게 돌아간다.
//  - 고르는 순서: 표본이 모자란 글자 → 표본이 없는 점수대 → C·F 점수대(2단계에 가장 모자람) → 함께 채점.
//    표본을 채운('충분') 글자는 모자란 글자 후보가 다 떨어진 뒤에만 낸다.
//    한 학생의 같은 글자는 처음 쓴 것과 마지막 쓴 것만, 한 학생·한 칸에 몰리지 않게 고른다.
import { listChars } from '../src/engine.js';
import { tally, BANDS, TARGET_PER_CHAR } from './dev-status.js';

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
export function attemptPatch(rating, uid, note = null) {
  const ex = rating.grade === 'X';
  const issue = rating.main_issue || null;
  return {
    dev_score: ex ? null : rating.score ?? GRADE_REP[rating.grade],
    dev_grade: ex ? null : rating.score != null ? gradeOf(rating.score) : rating.grade,
    dev_exact: ex ? null : rating.score != null,
    dev_issues: ex ? ['EXCLUDE'] : issue ? [issue] : [],
    dev_feedback: ex || !issue ? null : issue.replace('!', ''),
    dev_feedback_text: null,
    dev_note: note ?? rating.note ?? null,
    dev_labeled_at: new Date().toISOString(), dev_by: uid, batch_id: null,
  };
}
