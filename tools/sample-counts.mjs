// 저장소에만 있는 교사 표본(test/samples)을 글자 × 엔진 점수대별 개수로 세어 demo/sample-counts.js에 쓴다.
// 채점실 '현황' 표가 서버 채점분과 이 개수를 합쳐 '표본'으로 보여 준다. 개수만 담고 글씨·작성자는 담지 않는다.
// 서버 채점분(test/server-samples)은 채점실이 서버에서 바로 세므로 여기서 세지 않는다.
// 실행: node tools/sample-counts.mjs   (반영 절차 tools/APPLY.md 4단계에서 함께 돌린다)
import fs from 'node:fs';
import { evaluate } from '../src/engine.js';
import { migrateLabels, isExcluded } from '../src/labels.js';

const band = (v) => (v >= 90 ? 'S' : v >= 80 ? 'A' : v >= 70 ? 'B' : v >= 60 ? 'C' : 'F');
const dir = new URL('../test/samples/', import.meta.url);
const counts = {};
let n = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
  for (const s of d.samples || [d]) {
    if (!Number.isFinite(s.teacherScore) || isExcluded(migrateLabels(s.teacherIssues))) continue;
    const r = evaluate(s.char, s.strokes.map((st) => st.map(([x, y]) => ({ x, y }))), { device: s.device || 'finger', motorSupport: !!s.motorSupport });
    const b = band(r.score);
    (counts[s.char] ||= { S: 0, A: 0, B: 0, C: 0, F: 0 })[b]++;
    n++;
  }
}
const out = `// tools/sample-counts.mjs가 만든 파일(손으로 고치지 않음). 저장소 교사 표본 ${n}개의 글자 × 엔진 점수대별 개수\n`
  + `export const LOCAL_SAMPLE_COUNTS = ${JSON.stringify(counts)};\n`;
fs.writeFileSync(new URL('../demo/sample-counts.js', import.meta.url), out);
console.log(`demo/sample-counts.js: 표본 ${n}개, 글자 ${Object.keys(counts).length}개`);
