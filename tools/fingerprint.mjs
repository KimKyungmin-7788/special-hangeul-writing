// 채점 결과 지문: 고정된 시험 글씨들을 채점한 결과를 한 줄 해시로 줄인다.
// 채점 결과가 바뀌었는데 버전(ENGINE_VERSION·PREP_VERSION)을 안 올리면 npm test가 실패한다(docs/versions.md).
// 버전을 올린 뒤 실행: node tools/fingerprint.mjs   → test/version-fingerprint.json 을 새로 쓴다
import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { evaluate, listChars, getTemplate, ENGINE_VERSION } from '../src/engine.js';
import { ITEMS, parsePath, observe, stepTol, PREP_VERSION } from '../src/prewrite.js';

const hash = (v) => crypto.createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 12);
const r3 = (v) => Math.round(v * 1000) / 1000;

// 한글: 글자마다 바르게 쓴 것과 흔한 실수 몇 가지(데이터와 무관하게 늘 같은 입력)
function engineRuns() {
  const out = [];
  // 고구그(syllableH)는 같은 자모의 조합이라 빼고, 기기는 글자마다 번갈아(테스트 시간을 몇 초로)
  const chars = [...new Set(['consonant', 'vowel', 'syllable'].flatMap((g) => listChars(g)))];
  chars.forEach((ch, k) => {
    const S = getTemplate(ch).strokes.map((s) => s.points.map((p) => ({ x: p.x, y: p.y })));
    const variants = {
      exact: S,
      shifted: S.map((s) => s.map((p) => ({ x: p.x + 0.06, y: p.y + 0.04 }))),
      reversed: [S[0].slice().reverse(), ...S.slice(1)],
      swapped: S.length > 1 ? [S[1], S[0], ...S.slice(2)] : S,
      joined: S.length > 1 ? [S[0].concat(S[1]), ...S.slice(2)] : S,
    };
    const device = k % 2 ? 'pen' : 'finger';
    for (const [v, strokes] of Object.entries(variants)) {
      const r = evaluate(ch, strokes, { device });
      out.push([ch, v, device, r.score, r.issues.map((i) => i.code)]);
    }
  });
  return out;
}

// 쓰기 준비: 활동마다 걸음별로 바르게·옮겨서·반만 그린 것
function prepRuns() {
  const out = [];
  for (const it of ITEMS) {
    const T = parsePath(it.d).map((s) => s.pts);
    const variants = { exact: T, shifted: T.map((s) => s.map((p) => ({ x: p.x + 0.05, y: p.y + 0.03 }))), half: T.map((s) => s.slice(0, Math.ceil(s.length / 2))) };
    for (const step of [1, 2, 3, 4]) for (const [v, strokes] of Object.entries(variants)) {
      const o = observe(it, strokes, { tol: stepTol(step), step, align: step === 4 });
      out.push([it.id, step, v, o.stars, o.score, r3(o.cover), r3(o.stray), o.connected]);
    }
  }
  return out;
}

export function fingerprint() {
  return { engine: { version: ENGINE_VERSION, hash: hash(engineRuns()) }, prep: { version: PREP_VERSION, hash: hash(prepRuns()) } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = fingerprint(), file = new URL('../test/version-fingerprint.json', import.meta.url);
  let old = null; try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  for (const k of ['engine', 'prep']) if (old && old[k].hash !== f[k].hash && old[k].version === f[k].version) {
    console.error(`${k === 'engine' ? '한글 엔진' : '쓰기 준비'} 채점 결과가 바뀌었는데 버전(${f[k].version})이 그대로예요. 버전·날짜를 올리고 docs/versions.md에 적은 뒤 다시 실행하세요.`);
    process.exit(1);
  }
  fs.writeFileSync(new URL('../test/version-fingerprint.json', import.meta.url), JSON.stringify(f, null, 2) + '\n');
  console.log(`지문을 새로 썼어요: 한글 엔진 ${f.engine.version} (${f.engine.hash}) · 쓰기 준비 ${f.prep.version} (${f.prep.hash})`);
}
