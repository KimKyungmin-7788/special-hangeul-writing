// 받침 없는 두 글자 낱말 쓰기(2026-12-10). 글자마다 따로 채점(src/engine.js)하고, 두 글자 평균이 PASS_AVG 이상이면 통과.
// 낱말은 학생이 아는 말로, 받침과 된소리(ㄲㄸㅃㅆㅉ) 없이 골랐다. 순서는 쉬운 모음(ㅏㅗㅜㅣ)이 많은 낱말부터.
import { evaluate, getTemplate } from './engine.js';

export const PASS_AVG = 90;

export const WORDS = [
  // 1. ㅏ·ㅣ·ㅗ·ㅜ로 된 낱말
  '나무', '아기', '바다', '하마', '사자', '나비', '오이', '우유', '모자', '바지',
  '치마', '가지', '구두', '포도', '자두', '하나', '두부', '호두', '가수', '야구',
  '피자', '파도', '지구', '지도', '이모', '누나', '오리', '다리', '머리', '허리',
  // 2. ㅓ·ㅕ·ㅡ·ㅠ가 들어간 낱말
  '거미', '여우', '버스', '커피', '주스', '휴지', '비누', '모기', '기차', '소리',
  // 3. ㅐ·ㅔ·ㅖ와 섞인 모음(ㅘ·ㅟ·ㅢ)이 들어간 낱말
  '고래', '개미', '노래', '배추', '새우', '시계', '사과', '과자', '가위', '바위',
  '키위', '의자',
];

// 모든 글자가 엔진에 있는지(받침·된소리가 섞이면 여기서 걸린다)
for (const w of WORDS) for (const ch of w) if (!getTemplate(ch)) throw new Error(`낱말 '${w}'의 '${ch}'는 엔진에 없는 글자`);

// cells: [첫 글자 칸의 획들, 둘째 글자 칸의 획들] (칸마다 0~1 좌표)
export function evaluateWord(word, cells, opts = {}) {
  const chars = [...word];
  const results = chars.map((ch, i) => evaluate(ch, cells[i] || [], opts));
  const avg = Math.round((results.reduce((a, r) => a + r.score, 0) / results.length) * 10) / 10;
  return { word, chars, results, avg, pass: avg >= PASS_AVG };
}
