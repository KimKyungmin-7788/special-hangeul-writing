// 지금 src/ 를 stable/ 로 승격한다. 학생용 앱은 stable/ 주소를 불러온다.
// 조건: src/ 에 커밋하지 않은 변경이 없고, npm test 가 모두 통과해야 한다.
// 실행: npm run promote   → 그다음 stable/ 을 커밋해 main 에 올리면 배포된다.
import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const sh = (cmd) => execSync(cmd, { cwd: root, encoding: 'utf8' }).trim();

if (sh('git status --porcelain -- src')) {
  console.error('src/ 에 커밋하지 않은 변경이 있어요. 먼저 커밋한 뒤 승격하세요.');
  process.exit(1);
}
if (spawnSync('npm', ['test'], { cwd: root, stdio: 'inherit' }).status !== 0) {
  console.error('테스트가 통과하지 않아 승격하지 않았어요.');
  process.exit(1);
}

const src = new URL('src/', root), dst = new URL('stable/', root);
fs.rmSync(dst, { recursive: true, force: true });
fs.mkdirSync(dst);
for (const f of fs.readdirSync(src).filter((n) => n.endsWith('.js'))) fs.copyFileSync(new URL(f, src), new URL(f, dst));

const { ENGINE_VERSION, ENGINE_DATE } = await import(new URL('engine.js', dst));
const info = { engine: ENGINE_VERSION, engineDate: ENGINE_DATE, commit: sh('git rev-parse --short HEAD'), promotedAt: new Date().toISOString() };
fs.writeFileSync(new URL('version.json', dst), JSON.stringify(info, null, 2) + '\n');
console.log(`stable/ 승격 완료: 엔진 ${info.engine} (커밋 ${info.commit})`);
