// 채점실 '현황' 표: 글자 × 엔진 점수대(S·A·B·C·F)마다 채점 전 글씨 수와 모인 표본 수를 보여 준다.
// 표본 = 서버에서 채점한 글씨(dev_score 있음, 채점 제외 뺌) + 저장소 교사 표본(demo/sample-counts.js).
// 칸을 누르면 그 글자·점수대의 채점 전 글씨만 목록에 불러온다. 목표는 2단계 준비 점검의 '글자마다 표본 5개'.
import { listChars } from '../src/engine.js';
import { LOCAL_SAMPLE_COUNTS } from './sample-counts.js';

export const BANDS = ['S', 'A', 'B', 'C', 'F'];
export const BAND_RANGE = { S: '90~100', A: '80~89', B: '70~79', C: '60~69', F: '0~59' };
export const TARGET_PER_CHAR = 5; // tools/readiness.mjs CRITERIA.perChar와 같게
const GROUPS = [['consonant', '자음'], ['vowel', '모음'], ['syllable', '가나다'], ['syllableH', '고구그']];
const bandOf = (v) => (v >= 90 ? 'S' : v >= 80 ? 'A' : v >= 70 ? 'B' : v >= 60 ? 'C' : 'F');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// rows: [{ ch, engine_score, dev_score, dev_labeled_at }] (쓰기 준비 글씨는 빼고 넘긴다)
export function tally(rows) {
  const t = {};
  const cell = (ch, b) => ((t[ch] ||= Object.fromEntries(BANDS.map((x) => [x, { todo: 0, server: 0, local: 0 }]))))[b];
  for (const r of rows) {
    if (r.engine_score == null) continue;
    const c = cell(r.ch, bandOf(r.engine_score));
    if (!r.dev_labeled_at) c.todo++;
    else if (r.dev_score != null) c.server++;
  }
  for (const [ch, bs] of Object.entries(LOCAL_SAMPLE_COUNTS)) for (const b of BANDS) cell(ch, b).local += bs[b] || 0;
  return t;
}

export function renderStatus(box, t, onPick) {
  const sum = (ch, k) => BANDS.reduce((a, b) => a + (t[ch]?.[b]?.[k] || 0), 0);
  const samples = (ch) => sum(ch, 'server') + sum(ch, 'local');
  const all = GROUPS.flatMap(([g]) => listChars(g));
  const core = GROUPS.slice(0, 3).flatMap(([g]) => listChars(g)); // 2단계 점검 글자 49자
  const totTodo = all.reduce((a, ch) => a + sum(ch, 'todo'), 0);
  const totSamp = all.reduce((a, ch) => a + samples(ch), 0);
  const met = core.filter((ch) => samples(ch) >= TARGET_PER_CHAR).length;
  const need = core.reduce((a, ch) => a + Math.max(0, TARGET_PER_CHAR - samples(ch)), 0);
  const byBand = BANDS.map((b) => `${b} ${all.reduce((a, ch) => a + (t[ch]?.[b]?.server || 0) + (t[ch]?.[b]?.local || 0), 0)}`).join(' · ');

  box.replaceChildren(
    el('div', { className: 'st-head' },
      el('b', { textContent: '글자별 · 점수대별 현황' }),
      el('span', { className: 'muted', textContent: '점수대는 앱(엔진) 점수 기준. 칸: 채점 전 / 표본' })),
    el('div', { className: 'st-sum' },
      stat('채점 전', `${totTodo}개`),
      stat('모인 표본', `${totSamp}개`, `서버 채점 + 예전 교사 표본 · ${byBand}`),
      stat(`글자당 ${TARGET_PER_CHAR}개 넘은 글자`, `${met} / ${core.length}자`, '자음·모음·가나다 기준'),
      stat('목표까지 더 채점', `${need}개`, `모든 글자를 ${TARGET_PER_CHAR}개까지 채우면`)),
    el('p', { className: 'st-legend' },
      el('span', { className: 'st-key' }, el('span', { className: 'todo', textContent: '12' }), ' / ', el('b', { textContent: '0' })), ' = 채점 전 12개 / 모인 표본 0개   ',
      el('span', { className: 'st-key gap', textContent: '주황' }), ' 표본 없음(먼저 채점)   ',
      el('span', { className: 'st-key has', textContent: '초록' }), ' 표본 있음   ',
      el('span', { className: 'st-key ok', textContent: '충분 · 그만' }), ` 표본 ${TARGET_PER_CHAR}개를 채운 글자(더 안 해도 돼요)   `,
      el('span', { className: 'muted', textContent: '칸을 누르면 그 글씨만 목록에 나와요' })),
  );
  const grid = el('div', { className: 'st-groups' });
  box.append(grid);
  for (const [g, name] of GROUPS) {
    const chars = listChars(g);
    const table = el('table', { className: 'st-table' });
    table.append(el('thead', {}, el('tr', {},
      el('th', { textContent: '글자', scope: 'col' }),
      ...BANDS.map((b) => el('th', { scope: 'col' }, b, el('small', { textContent: BAND_RANGE[b] }))),
      el('th', { scope: 'col', textContent: '채점 전' }),
      el('th', { scope: 'col', textContent: `표본 / ${TARGET_PER_CHAR}` }))));
    const tb = el('tbody');
    for (const ch of chars) {
      // 글자당 표본 5개를 채운 글자는 '충분': 줄을 흐리게, 주황(먼저 채점) 표시를 없앤다
      const enough = samples(ch) >= TARGET_PER_CHAR;
      const tr = el('tr', { className: enough ? 'enough' : '' }, el('th', { scope: 'row', className: 'st-ch', textContent: ch }));
      for (const b of BANDS) {
        const c = t[ch]?.[b] || { todo: 0, server: 0, local: 0 }, s = c.server + c.local;
        const cls = s > 0 ? 'has' : c.todo > 0 && !enough ? 'gap' : 'none';
        const td = el('td', { className: `st-cell ${cls}` });
        if (c.todo + s === 0) td.textContent = '·';
        else {
          const btn = el('button', { type: 'button', disabled: c.todo === 0, title: `${ch} ${b}(${BAND_RANGE[b]}점): 채점 전 ${c.todo}개, 표본 ${s}개${c.local ? ` (예전 교사 표본 ${c.local})` : ''}` },
            el('span', { className: 'todo', textContent: c.todo }), ' / ', el('b', { textContent: s }));
          btn.onclick = () => onPick(ch, b);
          td.append(btn);
        }
        tr.append(td);
      }
      const s = samples(ch);
      tr.append(el('td', { className: 'st-num', textContent: sum(ch, 'todo') }),
        el('td', { className: `st-num ${enough ? 'ok' : 'short'}` }, enough ? el('span', { className: 'st-enough', textContent: `${s} 충분 · 그만` }) : `${s} (${TARGET_PER_CHAR - s}개 더)`));
      tb.append(tr);
    }
    table.append(tb);
    grid.append(el('details', { className: 'st-group', open: g !== 'syllableH' || chars.some((ch) => sum(ch, 'todo')) },
      el('summary', { textContent: `${name} (${chars.length}자) · 충분 ${chars.filter((ch) => samples(ch) >= TARGET_PER_CHAR).length}자 · 채점 전 ${chars.reduce((a, ch) => a + sum(ch, 'todo'), 0)} · 표본 ${chars.reduce((a, ch) => a + samples(ch), 0)}` }),
      el('div', { className: 'st-scroll' }, table)));
  }
}
function stat(label, value, sub = '') {
  return el('div', { className: 'st-stat' }, el('small', { textContent: label }), el('b', { textContent: value }), sub ? el('span', { className: 'muted', textContent: sub }) : '');
}

// 서버에서 글씨 전체의 글자·점수만 가져온다(1000개씩 나눠서)
export async function fetchAllForStatus(list) {
  const out = [];
  for (let off = 0; off < 20000; off += 1000) {
    const q = new URLSearchParams({ select: 'ch,engine_score,dev_score,dev_labeled_at', prep_step: 'is.null', order: 'created_at.asc', limit: '1000', offset: String(off) });
    const { rows } = await list(q.toString());
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}
