// 골든 테스트: 템플릿에서 만든 '정답 글씨'와 일부러 틀린 글씨로 채점이 의도대로 나오는지 확인한다.
// 실행: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, checkStroke, listChars, getTemplate } from '../src/engine.js';
import { feedbackKo } from '../src/feedback-ko.js';

// 결정적 흔들림(난수 대신)
const jitter = (s, amt = 0.012) => s.map((p, i) => ({ x: p.x + Math.sin(i * 1.7) * amt, y: p.y + Math.cos(i * 2.3) * amt }));
const perfect = (ch) => getTemplate(ch).strokes.map((s) => jitter(s.points));
const codes = (r) => r.issues.map((i) => i.code);

test('자음 14자, 모음 21자가 모두 있다', () => {
  assert.equal(listChars('consonant').length, 14);
  assert.equal(listChars('vowel').length, 21);
  assert.equal(listChars('syllable').join(''), '가나다라마바사아자차카타파하');
  assert.equal(listChars('syllableH').join(''), '고노도로모보소오조초코토포호구누두루무부수우주추쿠투푸후그느드르므브스으즈츠크트프흐');
  assert.equal(listChars().length, 91);
});

test('고·구·그 꼴: 모음 획순(ㅗ는 꼭지 먼저, ㅜ는 가로 먼저)과 서로 헷갈린 글자', () => {
  const last = (ch) => getTemplate(ch).strokes.slice(-2).map((s) => s.type).join('');
  assert.equal(last('고'), '세로가로');
  assert.equal(last('구'), '가로세로');
  assert.equal(getTemplate('그').strokes.at(-1).type, '가로');
  const exact = (ch) => getTemplate(ch).strokes.map((s) => s.points.map((p) => ({ ...p })));
  for (const [wrote, target] of [['구', '고'], ['고', '가'], ['노', '고'], ['두', '부']]) {
    assert.ok(evaluate(target, exact(wrote)).score <= 60, `${wrote} → ${target}`);
  }
});

test('모음 획은 가로는 왼→오, 세로는 위→아래', async () => {
  const { VOWELS } = await import('../src/strokes-vowels.js');
  for (const [ch, def] of Object.entries(VOWELS)) for (const s of def.strokes) {
    const [[x1, y1], [x2, y2]] = s.points;
    if (s.type === '가로') assert.ok(x2 > x1 && y1 === y2, `${ch} 가로`);
    else assert.ok(y2 > y1 && x1 === x2, `${ch} 세로`);
  }
});

test('모음 획순: ㅏ는 ㅣ 먼저, ㅓ는 가로 먼저, ㅘ는 ㅗ 다 쓰고 ㅏ', () => {
  const types = (ch) => getTemplate(ch).strokes.map((s) => s.type).join(',');
  assert.equal(types('ㅏ'), '세로,가로');
  assert.equal(types('ㅓ'), '가로,세로');
  assert.equal(types('ㅘ'), '세로,가로,세로,가로');
  assert.equal(types('ㅝ'), '가로,세로,가로,세로');
});

test('바르게 쓴 자음·모음은 모두 90점 이상', () => {
  for (const ch of listChars()) {
    const r = evaluate(ch, perfect(ch));
    assert.ok(r.score >= 90, `${ch}: ${r.score} ${JSON.stringify(r.parts)}`);
    assert.deepEqual(codes(r), [], `${ch}: ${codes(r)}`);
  }
});

test('획순을 바꾸면 WRONG_ORDER, 점수가 떨어진다', () => {
  const s = perfect('ㄷ');
  const r = evaluate('ㄷ', [s[1], s[0]]);
  assert.ok(codes(r).includes('WRONG_ORDER'));
  assert.ok(r.parts.order < 1);
  assert.ok(r.score < 70, `획순이 틀리면 C 이하여야 함: ${r.score}`);
});

test('획 방향을 거꾸로 그으면 WRONG_DIRECTION', () => {
  const s = perfect('ㅂ');
  s[2] = [...s[2]].reverse();
  const r = evaluate('ㅂ', s);
  assert.deepEqual(r.issues.find((i) => i.code === 'WRONG_DIRECTION').strokes, [2]);
});

test('ㅇ을 시계 방향으로 돌리면 WRONG_DIRECTION, 아래에서 시작해도 반시계면 통과', () => {
  const s = perfect('ㅇ')[0];
  assert.ok(codes(evaluate('ㅇ', [[...s].reverse()])).includes('WRONG_DIRECTION'));
  const fromBottom = s.slice(16).concat(s.slice(0, 16));
  const r = evaluate('ㅇ', [fromBottom]);
  assert.ok(r.score >= 85, `${r.score}`);
});

test('획이 빠지면 MISSING_STROKE, 더 그으면 EXTRA_STROKE', () => {
  const s = perfect('ㅁ');
  assert.ok(codes(evaluate('ㅁ', s.slice(0, 2))).includes('MISSING_STROKE'));
  assert.ok(codes(evaluate('ㅁ', [...s, s[0]])).includes('EXTRA_STROKE'));
});

test('작게 쓰면 TOO_SMALL, 모양 점수는 유지', () => {
  const s = perfect('ㄱ').map((st) => st.map((p) => ({ x: 0.5 + (p.x - 0.5) * 0.5, y: 0.5 + (p.y - 0.5) * 0.5 })));
  const r = evaluate('ㄱ', s);
  assert.ok(codes(r).includes('TOO_SMALL'));
  assert.ok(r.parts.shape > 0.9);
});

test('낙서는 40점 미만', () => {
  const scribble = [Array.from({ length: 40 }, (_, i) => ({ x: 0.5 + 0.3 * Math.sin(i), y: 0.2 + i / 60 }))];
  const r = evaluate('ㅂ', scribble);
  assert.ok(r.score < 40, `${r.score}`);
});

// 교사 표본에서 펜을 더 엄격하게 볼 근거가 없어 펜 = 손가락으로 맞췄다(2026-11-19)
test('전자칠판이 손가락보다 너그럽고, 펜과 손가락은 같다', () => {
  const s = perfect('ㅅ').map((st) => jitter(st, 0.05));
  const finger = evaluate('ㅅ', s, { device: 'finger' }).score;
  assert.ok(evaluate('ㅅ', s, { device: 'board' }).score > finger);
  assert.equal(evaluate('ㅅ', s, { device: 'pen' }).score, finger);
});

test('checkStroke: 두 번째 획을 먼저 그으면 순서 틀림', () => {
  const s = perfect('ㄷ');
  const r = checkStroke('ㄷ', 0, s[1]);
  assert.equal(r.ok, false);
  assert.equal(r.wrongOrder, true);
  assert.equal(r.bestIndex, 1);
  assert.equal(checkStroke('ㄷ', 0, s[0]).ok, true);
  assert.equal(checkStroke('ㄷ', 0, [...s[0]].reverse()).wrongDirection, true);
});

// 점 p가 꺾은선 위에 있는지(거리)
const distToLine = (p, line) => Math.min(...line.slice(1).map((b, i) => {
  const a = line[i], dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}));

test('ㅅ·ㅈ·ㅊ 둘째 내림획은 앞 삐침 위에서 시작한다', async () => {
  const { CONSONANTS } = await import('../src/strokes-consonants.js');
  for (const [ch, from, to] of [['ㅅ', 0, 1], ['ㅈ', 0, 1], ['ㅊ', 1, 2]]) {
    const s = CONSONANTS[ch].strokes;
    const d = distToLine(s[to].points[0], s[from].points);
    assert.ok(d < 0.02, `${ch}: ${d}`);
  }
});

test('ㅎ 꼭지는 짧은 세로·짧은 가로 모두 정답', () => {
  const s = perfect('ㅎ');
  const flat = jitter([{ x: 0.4, y: 0.24 }, { x: 0.45, y: 0.24 }, { x: 0.5, y: 0.24 }, { x: 0.55, y: 0.24 }, { x: 0.6, y: 0.24 }]);
  const r = evaluate('ㅎ', [flat, s[1], s[2]]);
  assert.ok(r.score >= 90, `${r.score} ${r.issues.map((i) => i.code)}`);
  assert.equal(r.strokes[0].reversed, false);
});

// 교사 검수(11/19) 결과를 지키는지
test('검수 반영: ㅌ 획순, ㅊ·ㅎ 꼭지 간격, ㅅ 기울기·대칭', async () => {
  const { CONSONANTS: C } = await import('../src/strokes-consonants.js');
  assert.deepEqual(C['ㅌ'].strokes.map((s) => s.type), ['가로', '꺾임', '가로']);
  assert.ok(C['ㅌ'].strokes[0].points[0][1] < C['ㅌ'].strokes[2].points[0][1], 'ㅌ 1획은 위 가로');
  for (const ch of ['ㅊ', 'ㅎ']) {
    const s = C[ch].strokes;
    const gap = s[1].points[0][1] - s[0].points[1][1];
    assert.ok(gap > 0 && gap <= 0.03, `${ch} 꼭지 간격 ${gap}`);
  }
  const [a, b] = C['ㅅ'].strokes.map((s) => s.points);
  const angle = (Math.atan2(a[1][1] - a[0][1], a[0][0] - a[1][0]) * 180) / Math.PI;
  assert.ok(angle > 57 && angle < 61, `ㅅ 1획 각도 ${angle}`);
  const lowerLeft = Math.hypot(b[0][0] - a[1][0], b[0][1] - a[1][1]);
  const right = Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]);
  assert.ok(Math.abs(lowerLeft - right) < 0.01, `ㅅ 대칭 ${lowerLeft} ${right}`);
});

test('다른 글자를 쓰면 WRONG_CHAR, F', () => {
  for (const [target, written] of [['ㅏ', 'ㅓ'], ['ㅗ', 'ㅜ'], ['ㅐ', 'ㅔ'], ['ㄱ', 'ㄴ']]) {
    const r = evaluate(target, perfect(written));
    const it = r.issues.find((i) => i.code === 'WRONG_CHAR');
    assert.ok(it, `${target}←${written}: ${r.issues.map((i) => i.code)}`);
    assert.equal(it.looksLike, written);
    assert.equal(r.grade, 'F');
  }
});

test('엉성해도 맞는 글자는 WRONG_CHAR가 아니다', () => {
  for (const ch of listChars()) {
    const r = evaluate(ch, perfect(ch).map((s) => jitter(s, 0.04)));
    assert.ok(!codes(r).includes('WRONG_CHAR'), `${ch}: ${r.issues[0]?.looksLike}`);
  }
});

// 교사 체감 점수 표본(test/samples/*.json): 표본 하나짜리 파일과 연습 화면에서 내려받은 묶음 파일 모두 읽는다.
// 기준: 평균 차이 8점 이하, 하나하나는 15점 이하
// 교사가 '판정 기준과 다름'으로 확인한 표본(disputed에 사유)은 지우지 않고 남기되 이 검사에서는 뺀다
test('교사 채점 표본과 점수가 맞는다', async () => {
  const fs = await import('node:fs');
  const dir = new URL('./samples/', import.meta.url);
  // 같은 글씨를 다시 매긴 표본(획 좌표가 같음)은 하나로 묶고 교사 점수의 평균을 쓴다
  const groups = new Map();
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    const data = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
    for (const [k, s] of (data.samples || [data]).entries()) {
      if (s.disputed) continue;
      const key = JSON.stringify(s.strokes);
      if (!groups.has(key)) groups.set(key, { id: `${f}#${k}`, ...s, scores: [] });
      groups.get(key).scores.push(s.teacherScore);
    }
  }
  const all = [...groups.values()].map((g) => ({ ...g, teacherScore: g.scores.reduce((a, v) => a + v, 0) / g.scores.length }));
  const diffs = all.map((s) => {
    const r = evaluate(s.char, s.strokes.map((st) => st.map(([x, y]) => ({ x, y }))), { device: s.device || 'finger', motorSupport: !!s.motorSupport });
    return { id: s.id, char: s.char, engine: r.score, teacher: Math.round(s.teacherScore), d: r.score - s.teacherScore };
  });
  const mae = diffs.reduce((a, x) => a + Math.abs(x.d), 0) / diffs.length;
  const bad = diffs.filter((x) => Math.abs(x.d) > 15).map((x) => `${x.id} ${x.char}: 엔진 ${x.engine} / 교사 ${x.teacher}`);
  assert.ok(mae <= 8, `표본 ${diffs.length}개 평균 차이 ${mae.toFixed(1)}점`);
  assert.deepEqual(bad, [], '15점 넘게 어긋난 표본');
});

test('한 붓에 이어 쓰면 STROKES_JOINED, 이은 횟수만큼 감점, 다른 글자로 보지 않음', () => {
  const T = (c) => getTemplate(c).strokes.map((s) => s.points);
  const m = T('ㅁ'), d = T('ㄷ');
  // ㅁ 3획을 1획으로(2번 이음) → 최고 40, ㄷ 2획을 1획으로(1번 이음) → 최고 60
  for (const [ch, st, cap] of [['ㅁ', [...m[0], ...m[2], ...[...m[1]].reverse()], 40], ['ㄷ', [...[...d[1]].reverse(), ...d[0]], 60]]) {
    const r = evaluate(ch, [jitter(st)]);
    assert.equal(r.issues[0].code, 'STROKES_JOINED', `${ch}: ${codes(r)}`);
    assert.ok(!codes(r).includes('WRONG_CHAR'), ch);
    assert.ok(r.score <= cap && r.score >= cap - 5, `${ch}: ${r.score}`);
    assert.equal(feedbackKo(r)[0], '한 번에 이어서 쓰지 말고, 순서에 맞게 나눠서 쓰세요.');
  }
});

test('한 획을 나눠 쓰면 STROKE_SPLIT, 최고 72점', () => {
  const g = getTemplate('ㄱ').strokes[0].points;
  const r = evaluate('ㄱ', [jitter(g.slice(0, 16)), jitter(g.slice(15))]);
  assert.equal(r.issues[0].code, 'STROKE_SPLIT', codes(r).join());
  assert.ok(!codes(r).includes('WRONG_CHAR'));
  assert.ok(r.score <= 72 && r.score >= 65, `${r.score}`);
  assert.equal(feedbackKo(r)[0], '두 번에 나눠 쓰지 말고 한 번에 써야 해요.');
});

test('바르게(조금 엉성하게) 쓴 글자는 이어 쓰기·나눠 쓰기로 보지 않는다', async () => {
  for (const ch of listChars()) for (const a of [0.012, 0.04]) {
    const r = evaluate(ch, perfect(ch).map((s) => jitter(s, a)));
    assert.ok(!codes(r).some((c) => c === 'STROKES_JOINED' || c === 'STROKE_SPLIT'), `${ch}(${a}): ${codes(r)}`);
  }
  // 교사 표본에는 일부러 이어·나눠 쓴 글씨도 있으므로, 획 수를 맞게 쓴 표본만 검사한다(실수로 찍힌 점은 빼고 셈)
  const fs = await import('node:fs');
  const dir = new URL('./samples/', import.meta.url);
  const len = (st) => st.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - st[i][0], p[1] - st[i][1]), 0);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    const data = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
    for (const s of data.samples || [data]) {
      if (s.strokes.filter((st) => len(st) >= 0.02).length !== getTemplate(s.char).strokes.length) continue;
      const r = evaluate(s.char, s.strokes.map((st) => st.map(([x, y]) => ({ x, y }))), { device: s.device || 'finger', motorSupport: !!s.motorSupport });
      assert.ok(!codes(r).some((c) => c === 'STROKES_JOINED' || c === 'STROKE_SPLIT'), `${f} ${s.char}: ${codes(r)}`);
    }
  }
});

test('획이 접점을 넘어가면 OVERSHOOT, 크게 감점', () => {
  // ㅔ: 짧은 가로가 첫 세로를 뚫고 둘째 세로까지 감
  const e = perfect('ㅔ');
  e[0] = jitter([{ x: 0.27, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.73, y: 0.5 }]);
  const r = evaluate('ㅔ', e);
  const it = r.issues.find((i) => i.code === 'OVERSHOOT');
  assert.ok(it, codes(r).join());
  assert.equal(it.stroke, 0);
  assert.equal(it.into, 1);
  assert.ok(r.score <= 45, `${r.score}`);
  assert.equal(feedbackKo(r)[0], '1번째 획이 2번째 획을 넘어갔어요. 닿는 곳에서 멈춰요.');
  // ㅛ: 세로가 가로획 아래로 뚫고 내려감
  const y = perfect('ㅛ');
  y[1] = jitter([{ x: 0.62, y: 0.32 }, { x: 0.62, y: 0.58 }, { x: 0.62, y: 0.75 }]);
  assert.ok(codes(evaluate('ㅛ', y)).includes('OVERSHOOT'));
});

test('바르게(조금 엉성하게) 쓴 글자는 OVERSHOOT로 보지 않는다', () => {
  for (const ch of listChars()) for (const a of [0.012, 0.03]) {
    const r = evaluate(ch, perfect(ch).map((s) => jitter(s, a)));
    assert.ok(!codes(r).includes('OVERSHOOT'), `${ch}(${a}): ${JSON.stringify(r.issues)}`);
  }
});

test('실수로 찍힌 점은 무시하고, 꺾이는 곳에서 이어 쓴 ㄱ은 나눠 쓰기로 본다', () => {
  const g = getTemplate('ㄱ').strokes[0].points;
  const dot = [{ x: 0.5, y: 0.5 }, { x: 0.501, y: 0.5 }];
  assert.ok(evaluate('ㄱ', [jitter(g), dot]).score >= 90, '점 하나가 더 있어도 바른 ㄱ');
  // 가로를 긋고 펜을 뗐다가 꺾이는 곳에서 바로 이어 내림(끝·시작 간격 0.03)
  const h = g.slice(0, 16), v = g.slice(15).map((p, i) => (i === 0 ? { x: p.x + 0.02, y: p.y + 0.02 } : p));
  const r = evaluate('ㄱ', [jitter(h), jitter(v)]);
  assert.equal(r.issues[0].code, 'STROKE_SPLIT', codes(r).join());
});

test('ㅈ을 ㅡ+ㅅ 3획으로 쓰면 ALT_FORM, 최고 65점, 바른 획 수 안내', () => {
  const st = [[[0.15, 0.22], [0.85, 0.22]], [[0.52, 0.22], [0.2, 0.85]], [[0.42, 0.5], [0.82, 0.85]]]
    .map(([a, b]) => jitter(Array.from({ length: 12 }, (_, i) => ({ x: a[0] + (b[0] - a[0]) * i / 11, y: a[1] + (b[1] - a[1]) * i / 11 }))));
  const r = evaluate('ㅈ', st);
  assert.equal(r.issues[0].code, 'ALT_FORM', codes(r).join());
  assert.ok(r.score <= 65 && r.score >= 55, `${r.score}`);
  assert.equal(feedbackKo(r)[0], "ㅈ은(는) 2획으로 써요. '획순 보기'로 순서를 확인해 봐요.");
});

test('닿아야 할 획에서 멀리 떨어지면 GAP', () => {
  const s = perfect('ㅈ');
  s[1] = jitter([{ x: 0.7, y: 0.52 }, { x: 0.85, y: 0.7 }, { x: 0.95, y: 0.85 }]);
  assert.ok(codes(evaluate('ㅈ', s)).includes('GAP'));
});

test('피드백 문구가 나온다', () => {
  const s = perfect('ㄷ');
  const msgs = feedbackKo(evaluate('ㄷ', [s[1], s[0]]));
  assert.ok(msgs.some((m) => m.includes('순서')));
});

test('측정값(measures)은 모든 글자에서 같은 열을 유한한 숫자로 낸다', () => {
  const keys = Object.keys(evaluate('ㄱ', []).measures);
  for (const ch of listChars()) for (const st of [perfect(ch), perfect(ch).map((s) => jitter(s, 0.04)), []]) {
    const m = evaluate(ch, st).measures;
    assert.deepEqual(Object.keys(m), keys, ch);
    for (const [k, v] of Object.entries(m)) assert.ok(Number.isFinite(v), `${ch} ${k}=${v}`);
  }
});

// 교사가 표본에 고른 평가 항목(teacherIssues, src/labels.js)과 엔진이 찾은 문제를 같은 항목으로 바꿔 견준다.
// 아직 표본이 적어 실패로 보지 않고 숫자만 알린다.
test('교사가 고른 항목과 엔진 항목 비교 (보고만)', async (t) => {
  const fs = await import('node:fs');
  const { migrateLabels, labelCodes, engineToLabels } = await import('../src/labels.js');
  const dir = new URL('./samples/', import.meta.url);
  let labeled = 0, picked = 0, found = 0, extra = 0;
  const missed = {};
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    const data = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
    for (const s of data.samples || [data]) {
      const mine = migrateLabels(s.teacherIssues);
      if (!mine || s.disputed || mine.includes('EXCLUDE')) continue;
      const want = labelCodes(mine);
      const got = labelCodes(engineToLabels(evaluate(s.char, s.strokes.map((st) => st.map(([x, y]) => ({ x, y }))), { device: s.device || 'finger', motorSupport: !!s.motorSupport }).issues));
      labeled++; picked += want.length;
      for (const c of want) if (got.includes(c)) found++; else missed[c] = (missed[c] || 0) + 1;
      extra += got.filter((c) => !want.includes(c)).length;
    }
  }
  t.diagnostic(labeled
    ? `항목 표시 표본 ${labeled}개: 교사가 고른 항목 ${picked}개 중 엔진이 찾음 ${found}개, 엔진만 짚음 ${extra}개, 놓친 항목 ${JSON.stringify(missed)}`
    : '항목 표시가 있는 표본이 아직 없음');
});

test('소리 피드백은 가장 중요한 문제 하나를 짧게, 문제 없고 점수 좋으면 말하지 않음', async () => {
  const { speechKo } = await import('../src/feedback-ko.js');
  assert.equal(speechKo(evaluate('ㄱ', perfect('ㄱ'))), null);
  const g = getTemplate('ㄱ').strokes[0].points;
  assert.equal(speechKo(evaluate('ㄱ', [jitter(g.slice(0, 16)), jitter(g.slice(15))])), '끊지 말고 이어서 쓰세요.');
  const e = perfect('ㅔ');
  e[0] = jitter([{ x: 0.27, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.73, y: 0.5 }]);
  assert.equal(speechKo(evaluate('ㅔ', e)), '첫 번째 획이 넘어갔어요. 닿는 곳에서 멈춰요.');
  assert.equal(speechKo(evaluate('ㄱ', [])), '칸 안에 글자를 써 봐요.');
  // 문제 코드마다 한 문장(40자 이내)
  for (const ch of listChars()) for (const st of [perfect(ch).reverse(), perfect(ch).map((s) => [...s].reverse()), perfect(ch).slice(1)]) {
    const r = evaluate(ch, st);
    const line = speechKo(r);
    if (r.issues.length) assert.ok(line && line.length <= 40, `${ch} ${r.issues.map((i) => i.code)}: ${line}`);
  }
});

test('점수 풀이: 상한이 점수를 정하면 그 문제를, 겹친 문제는 추가 감점 없음으로 알려 준다', async () => {
  const { explainScore } = await import('../src/engine.js');
  const { explainKo } = await import('../src/feedback-ko.js');
  const e = perfect('ㅔ');
  e[0] = jitter([{ x: 0.27, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.73, y: 0.5 }]);
  const r = evaluate('ㅔ', e);
  const ex = explainScore(r);
  assert.equal(ex.binding.code, 'OVERSHOOT');
  assert.equal(ex.binding.cap, r.score);
  assert.match(explainKo(r)[0].text, /넘어감 → 최고 \d+/);
  // 문제 없이 바르게 쓰면 '감점 없음' 또는 작은 감점만
  const ok = explainKo(evaluate('ㄱ', perfect('ㄱ')));
  assert.ok(ok.every((k) => k.kind !== 'cap'));
  // 모든 글자에서 풀이가 점수와 맞는다: 상한이 있으면 점수 = 상한, 없으면 점수 = 항목 합
  for (const ch of listChars()) for (const st of [perfect(ch), perfect(ch).map((s) => jitter(s, 0.05)), perfect(ch).reverse()]) {
    const rr = evaluate(ch, st), x = explainScore(rr);
    assert.equal(rr.score, x.binding ? x.binding.cap : Math.min(x.fromParts, x.caps[0]?.cap ?? 100), `${ch} ${rr.score} ${JSON.stringify(x)}`);
  }
});

// 채점실에서 제출되어 반영된 표본(test/server-samples). 엔진을 고치기 전까지는 실패로 보지 않고 정확도만 알린다.
test('채점실 표본과 엔진 차이 (보고만)', async (t) => {
  const fs = await import('node:fs');
  const f = new URL('./server-samples/labeled.json', import.meta.url);
  if (!fs.existsSync(f)) { t.diagnostic('채점실 표본이 아직 없음'); return; }
  const ss = JSON.parse(fs.readFileSync(f, 'utf8')).samples;
  const d = ss.map((s) => evaluate(s.char, s.strokes.map((st) => st.map(([x, y]) => ({ x, y }))), { device: s.device || 'finger', motorSupport: !!s.motorSupport }).score - s.teacherScore);
  const mae = d.reduce((a, v) => a + Math.abs(v), 0) / (d.length || 1);
  t.diagnostic(`채점실 표본 ${ss.length}개: 평균 차이 ${mae.toFixed(1)}점, 15점 넘게 어긋남 ${d.filter((v) => Math.abs(v) > 15).length}개`);
});

test('운동 지원: 운동 조절 문제(끊어 씀·넘어감)는 너그럽게, 배워야 할 오류(획순·다른 글자)는 그대로', async () => {
  const { ISSUE_KIND } = await import('../src/engine.js');
  const g = getTemplate('ㄱ').strokes[0].points;
  const split = [jitter(g.slice(0, 16)), jitter(g.slice(15))];
  const a = evaluate('ㄱ', split), b = evaluate('ㄱ', split, { motorSupport: true });
  assert.equal(a.issues[0].kind, 'motor');
  assert.ok(b.score > a.score && b.score <= 88, `${a.score} → ${b.score}`);
  assert.equal(b.motorSupport, true);
  const order = perfect('ㅏ').reverse();
  assert.equal(evaluate('ㅏ', order).score, evaluate('ㅏ', order, { motorSupport: true }).score);
  for (const c of ['WRONG_CHAR', 'WRONG_ORDER', 'WRONG_DIRECTION', 'MISSING_STROKE']) assert.equal(ISSUE_KIND[c], 'error');
  // 바르게 쓴 글자는 운동 지원과 상관없이 높다
  for (const ch of listChars()) assert.ok(evaluate(ch, perfect(ch), { motorSupport: true }).score >= 90, ch);
});

test('가나다: 자음을 먼저 다 쓰고 ㅏ, ㅏ를 먼저 쓰면 획순, 자음만 쓰면 획 빠짐', () => {
  const ga = getTemplate('가');
  assert.deepEqual(ga.parts, ['ㄱ', 'ㅏ']);
  assert.equal(ga.strokes.length, 3);
  const p = perfect('가');
  assert.ok(evaluate('가', p).score >= 90);
  assert.ok(codes(evaluate('가', [p[1], p[2], p[0]])).includes('WRONG_ORDER'));
  assert.ok(codes(evaluate('가', [p[0]])).includes('MISSING_STROKE'));
  // 낱자 ㄱ을 '가'로 판정하지 않는다(낱자는 낱자끼리 견줌)
  assert.ok(!codes(evaluate('ㄱ', perfect('ㄱ'))).includes('WRONG_CHAR'));
});

// 평가 항목(src/labels.js)
test('평가 항목: 엔진 코드 변환·예전 표시 옮기기·먼저 말할 항목', async () => {
  const { engineToLabels, migrateLabels, migrateFeedback, primaryLabel, labelCodes, LABELS } = await import('../src/labels.js');
  const { rubricFor } = await import('../demo/rubric.js');
  assert.equal(LABELS.length, 12);
  // 점수 대상 아님: 까닭 태그가 붙어도 같게 본다. 미완성은 점수는 있지만 2단계 학습에서 뺀다
  const { isExcluded, isNoTrain } = await import('../src/labels.js');
  assert.ok(isExcluded(['EXCLUDE']) && isExcluded(['EXCLUDE.SCRIBBLE']) && !isExcluded(['OVERSHOOT']) && !isExcluded(null));
  assert.ok(isNoTrain(['UNFINISHED']) && isNoTrain(['EXCLUDE.MISTOUCH']) && !isNoTrain(['STROKE_COUNT']));
  assert.deepEqual(engineToLabels([{ code: 'MISSING_STROKE' }, { code: 'ALT_FORM' }, { code: 'TOO_BIG' }]), ['STROKE_COUNT', 'SIZE']);
  assert.deepEqual(migrateLabels(['START_POINT', 'SLANT', 'PRAISE', 'MISSING_STROKE', 'EXTRA_STROKE']), ['WRONG_DIRECTION', 'SHAPE.SLANT', 'STROKE_COUNT']);
  assert.equal(migrateLabels(null), null);
  assert.equal(migrateFeedback('PRAISE'), null);
  assert.equal(migrateFeedback('LENGTH'), 'SHAPE');
  assert.deepEqual(labelCodes(['OVERSHOOT!', 'SHAPE', 'SHAPE.SLANT']), ['OVERSHOOT', 'SHAPE']);
  assert.equal(primaryLabel(['SIZE', 'OVERSHOOT'], null), 'OVERSHOOT');
  assert.equal(primaryLabel(['SIZE', 'OVERSHOOT'], 'SIZE'), 'SIZE');
  assert.equal(rubricFor(['OVERSHOOT!', 'SIZE']).name, '넘어감 · 뚜렷');
  assert.equal(rubricFor(['OVERSHOOT']).name, '넘어감 · 살짝');
  assert.equal(rubricFor([]).code, 'NONE');
});

// 뭉갬 후보는 보고만: 점수에 영향이 없어야 한다(측정값만 남김)
test('뭉갬 후보: 측정값만 남기고 점수는 그대로', () => {
  const pts = (a) => a.map(([x, y]) => ({ x, y }));
  // ㅂ을 한 붓에 구불구불 그린 글씨
  const scribble = [pts([[0.3, 0.2], [0.3, 0.8], [0.7, 0.8], [0.7, 0.2], [0.3, 0.5], [0.7, 0.5], [0.3, 0.2], [0.7, 0.8], [0.3, 0.8], [0.7, 0.2]])];
  const r = evaluate('ㅂ', scribble, { device: 'finger' });
  assert.equal(typeof r.measures.mashCandidate, 'number');
  assert.ok(!r.caps?.some((c) => c.code === 'MASH'), '뭉갬 후보로 상한을 걸지 않음');
  const m = evaluate('ㅂ', scribble, { device: 'finger', motorSupport: true });
  assert.equal(m.measures.mashCandidate, 0, '운동 지원 학생은 후보로 보지 않음');
});

// 쓰기 준비 21종(src/prewrite.js): 모양이 활동지 안에 있고, 그대로 따라 그리면 어느 방향이든 별 3개
test('쓰기 준비: 21종 모양과 별', async () => {
  const { ITEMS, parsePath, observe, obsCodes, resample, SHEET_W } = await import('../src/prewrite.js');
  assert.equal(ITEMS.length, 21);
  assert.deepEqual(ITEMS.map((i) => i.id), Array.from({ length: 21 }, (_, k) => String(k + 5).padStart(2, '0')));
  for (const it of ITEMS) {
    const S = parsePath(it.d);
    for (const p of S.flatMap((s) => s.pts)) assert.ok(p.x >= 0 && p.x <= SHEET_W && p.y >= 0 && p.y <= 1, `${it.id} 활동지 밖`);
    assert.equal(observe(it, S.map((s) => s.pts)).stars, 3, `${it.id} 정방향`);
    assert.equal(observe(it, S.map((s) => [...s.pts].reverse())).stars, 3, `${it.id} 반대 방향`);
    const moved = S.map((s) => s.pts.map((p) => ({ x: p.x * 0.6 + 0.3, y: p.y * 0.6 + 0.2 })));
    assert.equal(observe(it, moved, { tol: 0.11, align: true }).stars, 3, `${it.id} 보고 그리기(자리·크기 달라도)`);
    assert.ok(observe(it, []).stars === 0);
  }
  const circle = ITEMS.find((i) => i.id === '10'), half = parsePath(circle.d)[0].pts.slice(0, 12);
  assert.ok(observe(circle, [half]).stars < 3, '반만 그린 원은 별 3개가 아님');
  // 한 번에 긋기(prep-0.2): 같은 모양을 끊어 이어 그리면 별 1개, 크게 벗어나면 별 1개
  for (const it of ITEMS) {
    const parts = parsePath(it.d).flatMap((s) => { const p = resample(s.pts, 0.01), m = Math.floor(p.length / 2); return [p.slice(0, m + 1), p.slice(m)]; });
    const o = observe(it, parts);
    assert.ok(o.stars === 1 && !o.oneStroke && obsCodes(o).includes('BROKEN'), `${it.id} 끊어 그림 → 별 ${o.stars}`);
  }
  const line = parsePath(ITEMS.find((i) => i.id === '05').d).map((s) => s.pts);
  const bump = line.map((pts, k) => (k ? pts : [...pts.slice(0, 1), { x: pts[0].x + 0.25, y: 0.5 }, ...pts.slice(-1)]));
  const far = observe(ITEMS.find((i) => i.id === '05'), bump);
  assert.ok(far.farStray && far.stars === 1, `크게 휜 선 → 별 ${far.stars}`);
});

// 쓰기 준비 과정 관찰값(기록만): 바르게 그린 선과 흔들린 선·끊어 그은 선·둥글게 돈 모서리를 가른다
test('쓰기 준비: 과정 관찰값(시간·끊김·흔들림·모서리)', async () => {
  const { ITEMS, ITEM_BY_ID, parsePath, motion, resample, PREP_LABELS, prepAppLabels, observe } = await import('../src/prewrite.js');
  // 고르게 따라 그린 선: 점마다 시각을 붙인다(1초에 높이 0.5만큼, 획 사이 0.6초 쉼)
  const timed = (strokes) => { let t = 0; return strokes.map((s, k) => { if (k) t += 600; return resample(s, 0.01).map((p, i, a) => { if (i) t += (Math.hypot(p.x - a[i - 1].x, p.y - a[i - 1].y) / 0.5) * 1000; return { ...p, t: Math.round(t) }; }); }); };
  for (const it of ITEMS) {
    const m = motion(it, timed(parsePath(it.d).map((s) => s.pts)));
    assert.equal(m.extraLifts, 0, `${it.id} 끊김 없음`);
    assert.ok(m.jitter < 0.02, `${it.id} 흔들림 ${m.jitter}`);
    if (m.endpointErr != null) assert.ok(m.endpointErr < 0.01, `${it.id} 끝점 ${m.endpointErr}`);
    if (m.cornerErr != null) assert.ok(m.cornerErr < 0.02, `${it.id} 모서리 ${m.cornerErr}`);
    assert.ok(m.durationMs > 0 && m.speed > 0.3 && m.speed < 0.7, `${it.id} 시간·속도 ${m.durationMs} ${m.speed}`);
    assert.ok(m.speedCV < 0.3, `${it.id} 속도 고르기 ${m.speedCV}`);
  }
  const v = ITEM_BY_ID['05'], line = parsePath(v.d).map((s) => s.pts);
  // 흔들린 선
  const wobbly = line.map((s) => resample(s, 0.01).map((p, i) => ({ x: p.x + Math.sin(i * 1.9) * 0.012, y: p.y })));
  assert.ok(motion(v, timed(wobbly)).jitter > 0.1, '흔들린 선');
  // 크게 휘어 길에서 멀어진 선: 흔들림이 아니라 벗어난 거리로 잡는다
  const swerve = line.map((s) => resample(s, 0.01).map((p, i) => ({ x: p.x + Math.sin(i / 8) * 0.1, y: p.y })));
  const ms = motion(v, timed(swerve));
  assert.ok(ms.devMax > 0.08 && ms.devMean > motion(v, timed(line)).devMean + 0.03, '크게 휜 선');
  // 첫 세로선을 두 번 끊어 그음
  const r0 = resample(line[0], 0.01), cut = [r0.slice(0, 20), r0.slice(20), ...line.slice(1)];
  assert.equal(motion(v, timed(cut)).extraLifts, 1, '끊어 그음');
  // 직각선(11)의 모서리를 둥글게 돎: 꼭짓점 근처를 대각으로 질러 감
  const L = ITEM_BY_ID['11'], [a, b] = parsePath(L.d).map((s) => s.pts);
  const corner = a[1], round = [a[0], { x: corner.x, y: corner.y - 0.12 }, { x: corner.x + 0.12, y: corner.y }, a[2]];
  assert.ok(motion(L, timed([round, b])).cornerErr > motion(L, timed([a, b])).cornerErr + 0.02, '모서리 둥글림');
  // 시각이 없으면 시간 값은 비운다
  assert.equal(motion(v, line).durationMs, null);
  // 평가 항목 8개, 앱이 짚는 항목은 별 계산 값에서만
  assert.equal(PREP_LABELS.length, 8);
  assert.deepEqual(prepAppLabels(v, observe(v, line)), []);
  assert.ok(prepAppLabels(v, observe(v, [line[0]])).includes('P_PARTIAL'), '세로선 하나만 그림');
});

test('채점실 현황: 글자 × 점수대별로 채점 전·표본을 센다', async () => {
  const { tally } = await import('../demo/dev-status.js');
  const t = tally([
    { ch: 'ㄷ', engine_score: 95, dev_score: null, dev_labeled_at: null },
    { ch: 'ㄷ', engine_score: 65, dev_score: null, dev_labeled_at: null },
    { ch: 'ㄷ', engine_score: 65, dev_score: 60, dev_labeled_at: '2026-12-02' },
    { ch: 'ㄷ', engine_score: 40, dev_score: null, dev_labeled_at: '2026-12-02' }, // 채점 제외: 어느 쪽에도 안 셈
  ]);
  assert.equal(t['ㄷ'].S.todo, 1);
  assert.equal(t['ㄷ'].C.todo, 1);
  assert.equal(t['ㄷ'].C.server, 1);
  assert.equal(t['ㄷ'].F.todo + t['ㄷ'].F.server, 0);
});

test('함께 채점: 나눠 맡기·오늘 몫 고르기·비교·표본 칸', async () => {
  const { buildQueue, isCommon, ownerOf, mineToRate, compareRatings, attemptPatch } = await import('../demo/grade-queue.js');
  const raters = [{ user_id: 'u1', display_name: '김경민' }, { user_id: 'u2', display_name: '박진영' }];
  const ids = Array.from({ length: 200 }, (_, i) => `${(i * 2654435761 % 4294967296).toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`);
  // 모든 글씨는 함께 채점이거나 정확히 한 명 몫
  for (const id of ids) assert.equal([mineToRate(id, 'u1', raters), mineToRate(id, 'u2', raters)].filter(Boolean).length, isCommon(id) ? 2 : 1);
  const common = ids.filter(isCommon).length;
  assert.ok(common > 20 && common < 60, `함께 채점 ${common}/200`);
  assert.ok(ids.some((id) => !isCommon(id) && ownerOf(id, raters) === 'u2'));
  // 표본이 많은 ㄱ보다 표본 없는 ㅏ를 먼저, 한 학생의 같은 글자는 처음·마지막만
  const rows = ids.map((id, i) => ({ id, ch: i < 150 ? 'ㄱ' : 'ㅏ', writer: `초-3-0${i % 3 + 1}`, engine_score: [95, 85, 75, 65, 30][i % 5], dev_score: null, dev_labeled_at: null, created_at: `2026-11-${String(10 + (i % 20)).padStart(2, '0')}` }));
  const { picked } = buildQueue({ rows, me: 'u1', raters, ratedByMe: new Set(), size: 6 });
  assert.equal(picked[0].ch, 'ㅏ');
  // ㄱ은 예전 교사 표본으로 이미 5개를 넘어 '충분': ㅏ가 5개를 채울 때까지는 내지 않고, 그 뒤에야 여유분으로
  assert.equal(picked.map((p) => p.ch).join(''), 'ㅏㅏㅏㅏㅏㄱ');
  assert.equal(picked[5].reason, '충분한 글자(여유분)');
  const seen = {}; for (const p of picked) seen[`${p.writer}|${p.ch}`] = (seen[`${p.writer}|${p.ch}`] || 0) + 1;
  assert.ok(Object.values(seen).every((n) => n <= 2));
  assert.ok(picked.every((p) => mineToRate(p.id, 'u1', raters)));
  // 비교
  const cmp = compareRatings([
    { attempt_id: 'a', rater: 'u1', grade: 'B', main_issue: 'OVERSHOOT' }, { attempt_id: 'a', rater: 'u2', grade: 'C', main_issue: 'OVERSHOOT!' },
    { attempt_id: 'b', rater: 'u1', grade: 'S', main_issue: null }, { attempt_id: 'b', rater: 'u2', grade: 'S', main_issue: null },
    { attempt_id: 'c', rater: 'u1', grade: 'A', main_issue: null },
  ]);
  assert.deepEqual([cmp.n, cmp.sameGrade, cmp.withinOne, cmp.sameIssue], [2, 50, 100, 100]);
  const { compareDetail } = await import('../demo/grade-queue.js');
  const d = compareDetail([
    { attempt_id: 'a', rater: 'u1', grade: 'B', main_issue: 'OVERSHOOT' }, { attempt_id: 'a', rater: 'u2', grade: 'C', main_issue: 'OVERSHOOT!' },
    { attempt_id: 'b', rater: 'u1', grade: 'S', main_issue: null }, { attempt_id: 'b', rater: 'u2', grade: 'S', main_issue: null },
    { attempt_id: 'c', rater: 'u1', grade: 'A', main_issue: 'SHAPE' }, { attempt_id: 'c', rater: 'u2', grade: 'B', main_issue: 'GAP' },
  ], 'u1', 'u2', (id) => ({ a: 'ㄱ', b: 'ㅏ', c: '가' })[id]);
  assert.equal(d.n, 3);
  assert.equal(d.matrix.B.C, 1); assert.equal(d.matrix.S.S, 1);
  assert.ok(Math.abs(d.harsh - 2 / 3) < 1e-9, '상대가 평균 2/3등급 낮게');
  assert.ok(d.kappa > 0 && d.kappa < 1);
  assert.deepEqual(d.byIssue.OVERSHOOT, { n: 1, both: 1 });
  assert.deepEqual(d.byIssue.SHAPE, { n: 1, both: 0 });
  assert.deepEqual(d.byGroup['가나다'], { n: 1, same: 0 });
  // 표본 칸: 등급만 → 대표 점수, 제외 → 점수 없음
  assert.deepEqual([attemptPatch({ grade: 'B', score: null, main_issue: 'GAP!' }, 'u1').dev_score, attemptPatch({ grade: 'B', score: null, main_issue: 'GAP!' }, 'u1').dev_feedback], [75, 'GAP']);
  const x = attemptPatch({ grade: 'X', score: null, main_issue: null }, 'u1');
  assert.deepEqual([x.dev_score, x.dev_issues], [null, ['EXCLUDE']]);
  assert.deepEqual(attemptPatch({ grade: 'X', score: null, main_issue: 'SCRIBBLE' }, 'u1').dev_issues, ['EXCLUDE.SCRIBBLE']);
  const o = attemptPatch({ grade: 'C', score: null, main_issue: 'OTHER', note: '획이 떨림' }, 'u1');
  assert.deepEqual([o.dev_score, o.dev_issues, o.dev_feedback], [65, null, null]);
});

test('뭉갬 후보는 점수는 그대로, 학생에게는 \'천천히, 바르게\' 한 문장만', async () => {
  const { feedbackKo, speechKo, MASH_SAY } = await import('../src/feedback-ko.js');
  // 'ㅂ' 칸에 대각선을 이리저리 겹쳐 마구 그은 글씨(한 획)
  const corners = [[0.2, 0.2], [0.8, 0.8], [0.2, 0.8], [0.8, 0.2], [0.5, 0.15], [0.5, 0.85], [0.15, 0.5], [0.85, 0.5]];
  const zig = [Array.from({ length: 24 }, (_, i) => { const [x, y] = corners[i % 8]; return { x: x + (i % 3) * 0.01, y }; })];
  const r = evaluate('ㅂ', zig);
  assert.equal(r.measures.mashCandidate, 1, `엇갈림 ${r.measures.mashCrossings}, 길이 ${r.measures.mashLenRatio}`);
  assert.deepEqual(feedbackKo(r), [MASH_SAY]);
  assert.equal(speechKo(r), MASH_SAY);
  // 운동 지원 학생은 뭉갬 후보로 보지 않는다(원래 피드백)
  assert.equal(evaluate('ㅂ', zig, { motorSupport: true }).measures.mashCandidate, 0);
  assert.notDeepEqual(feedbackKo(evaluate('ㅂ', zig, { motorSupport: true })), [MASH_SAY]);
  // 바르게 쓴 글씨는 영향 없음
  const ok = evaluate('ㅂ', getTemplate('ㅂ').strokes.map((s) => s.points.map((p) => ({ ...p }))));
  assert.notDeepEqual(feedbackKo(ok), [MASH_SAY]);
});

// 숙달 기준: 같은 활동·걸음의 최근 5번 중 4번이 별 3개면 다음 걸음, 별 1개가 3번 이어지면 앞 걸음
test('쓰기 준비: 5번 중 4번 통과·되돌리기', async () => {
  const { stepDecision, everMastered } = await import('../src/prewrite.js');
  const d = (s, o) => stepDecision(s, o);
  assert.equal(d([]), 'stay');
  assert.equal(d([3]), 'stay', '한 번으로는 통과 아님');
  assert.equal(d([3, 3, 3]), 'stay');
  assert.equal(d([3, 3, 3, 3]), 'up', '네 번 연속이면 통과');
  assert.equal(d([3, 2, 3, 3, 3]), 'up', '5번 중 4번');
  assert.equal(d([3, 2, 3, 2, 3]), 'stay', '5번 중 3번은 아직');
  assert.equal(d([3, 3, 3, 2, 2, 3]), 'stay', '오래된 성공은 창 밖으로 빠짐');
  assert.equal(d([1, 1]), 'stay');
  assert.equal(d([1, 1, 1]), 'down', '별 1개 세 번이면 한 걸음 앞으로');
  assert.equal(d([1, 2, 1, 1]), 'stay', '별 2개가 끼면 이어진 실패가 아님');
  assert.equal(d([3], { once: true }), 'up', "'한 번에' 설정");
  assert.equal(d([2], { once: true }), 'stay');
  assert.equal(d([1, 1, 1], { once: true }), 'down');
  assert.equal(everMastered([true, true, false, true, true]), true);
  assert.equal(everMastered([true, false, true, false, true, false]), false);
  assert.equal(everMastered([false, true, true, true, true, false]), true, '중간 구간에서 넘었으면 숙달');
});

// 함께 채점 쓰기 준비 세트: 영역 5개에서 고르게, 한글 글씨와 섞이지 않게, 이미 채운 영역은 뒤로
test('함께 채점: 쓰기 준비 세트는 영역을 고르게', async () => {
  const { buildPrepQueue, buildQueue, prepItemOf, attemptPatch, PREP_TARGET_PER_AREA } = await import('../demo/grade-queue.js');
  const raters = [{ user_id: 'u1', display_name: '김경민' }];
  const id = (i) => `${(i * 2654435761 % 4294967296).toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`;
  // 단일 방향(05) 기록이 대부분, 다른 영역은 조금씩
  const chs = [...Array(60).fill('P05'), 'P08', 'P10', 'P11', 'P16', 'P22', 'P23'];
  const rows = chs.map((ch, i) => ({ id: id(i), ch, prep_step: 1 + (i % 4), writer: `초-3-0${i % 5}`, engine_score: 70, dev_score: null, dev_labeled_at: null, created_at: `2026-12-0${1 + (i % 7)}T0${i % 10}:00` }));
  rows.push({ id: id(999), ch: 'ㄱ', prep_step: null, writer: '초-3-01', engine_score: 80, dev_score: null, dev_labeled_at: null, created_at: '2026-12-01' });
  const { picked, leftToTarget } = buildPrepQueue({ rows, me: 'u1', raters, ratedByMe: new Set(), size: 10 });
  assert.equal(leftToTarget, 5 * PREP_TARGET_PER_AREA);
  assert.ok(picked.every((p) => prepItemOf(p)), '한글 글씨는 들어오지 않음');
  const areas = new Set(picked.slice(0, 5).map((p) => prepItemOf(p).area));
  assert.equal(areas.size, 5, `앞 5개가 영역 5개를 다 돎: ${[...areas]}`);
  // 한글 세트에는 쓰기 준비가 들어오지 않음
  assert.ok(buildQueue({ rows, me: 'u1', raters, ratedByMe: new Set(), size: 10 }).picked.every((p) => !prepItemOf(p)));
  // 단일 방향이 20개를 채우면 다른 영역부터
  const full = rows.map((r, i) => (r.ch === 'P05' && i < 25 ? { ...r, dev_labeled_at: '2026-12-07', dev_score: 80 } : r));
  const q2 = buildPrepQueue({ rows: full, me: 'u1', raters, ratedByMe: new Set(), size: 6 }).picked;
  assert.ok(q2.slice(0, 5).every((p) => prepItemOf(p).area !== 'single'), '채운 영역은 뒤로');
  // 쓰기 준비 항목은 dev_issues에는 들어가고 한글 피드백 칸에는 안 들어감
  const patch = attemptPatch({ grade: 'B', score: null, main_issue: 'P_STRAY' }, 'u1');
  assert.deepEqual(patch.dev_issues, ['P_STRAY']); assert.equal(patch.dev_feedback, null);
});

// 버전 빠뜨림 막기: 고정된 시험 글씨의 채점 결과(지문)가 저장된 것과 같아야 한다.
// 다르면 버전·날짜를 올리고 docs/versions.md에 적은 뒤 node tools/fingerprint.mjs (버전을 안 올리면 도구가 거부)
test('버전: 채점 결과가 바뀌면 버전을 올렸는지', async () => {
  const fs = await import('node:fs');
  const { fingerprint } = await import('../tools/fingerprint.mjs');
  const saved = JSON.parse(fs.readFileSync(new URL('./version-fingerprint.json', import.meta.url), 'utf8'));
  const now = fingerprint();
  for (const k of ['engine', 'prep']) {
    const name = k === 'engine' ? '한글 엔진(src/engine.js ENGINE_VERSION)' : '쓰기 준비(src/prewrite.js PREP_VERSION)';
    assert.deepEqual(now[k], saved[k], now[k].hash !== saved[k].hash
      ? `${name}: 채점 결과가 바뀌었어요. 버전·날짜를 올리고 docs/versions.md에 적은 뒤 node tools/fingerprint.mjs`
      : `${name}: 버전을 바꿨으면 node tools/fingerprint.mjs로 지문을 다시 써요`);
  }
  const doc = fs.readFileSync(new URL('../docs/versions.md', import.meta.url), 'utf8');
  assert.ok(doc.includes(`| ${now.engine.version} |`) && doc.includes(`| ${now.prep.version} |`), 'docs/versions.md에 지금 버전이 있어야 해요');
});

// 받침 없는 글자 전체(자음 14 × 모음 21)와 두 글자 낱말(src/words.js)
test('낱말: 받침 없는 글자 294자와 두 글자 낱말 통과 기준', async () => {
  const { WORDS, PASS_AVG, evaluateWord } = await import('../src/words.js');
  const all = [...listChars('syllable'), ...listChars('syllableH'), ...listChars('syllable-all')];
  assert.equal(all.length, 294, '가~하 14 + 고구그 42 + 나머지 238');
  assert.equal(listChars('syllable-all').length, 238);
  assert.ok(!listChars().some((ch) => listChars('syllable-all').includes(ch)), '낱말용 글자는 연습 탭 목록에 안 나옴');
  for (const ch of all) assert.ok(evaluate(ch, perfect(ch)).score >= 95, `${ch} 바르게 쓰면 95점 이상`);
  // 모음을 바꿔 쓰면 다른 글자
  for (const [t, w] of [['가', '거'], ['오', '우'], ['시', '사'], ['과', '고']]) assert.ok(codes(evaluate(t, perfect(w))).includes('WRONG_CHAR'), `${t} 자리에 ${w}`);
  assert.ok(WORDS.length >= 50);
  for (const w of WORDS) {
    const r = evaluateWord(w, [...w].map((ch) => perfect(ch)));
    assert.ok(r.pass && r.avg >= PASS_AVG, `${w} 바르게 쓰면 통과`);
  }
  const half = evaluateWord('나무', [perfect('나'), perfect('무').slice(0, 1)]);
  assert.ok(!half.pass, '한 글자를 덜 쓰면 통과 아님');
});
