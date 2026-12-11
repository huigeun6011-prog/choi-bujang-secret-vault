// 12단계 시험표 작성: npm run ops:check (-- --write)
// 1~11단계 정상·금지 요청을 보내고, --write일 때 docs/OPS_RESULTS.md와 public/ops-results.json에 결과를 씁니다.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runOpsCheck, summarize } from './ops-check.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const config = JSON.parse(readFileSync(resolve(root, 'aleph.config.json'), 'utf8'));
const rows = await runOpsCheck(config);
const s = summarize(rows);
const line = `총 ${s.total}건 · 배포 ${s.live} · 로컬 ${s.local} · 미실행 ${s.notRun} · 기대와 다름 ${s.mismatched}`;
if (process.argv.includes('--write')) {
  const deployed = await fetch(new URL('/aleph.json', config.publicAppUrl), { signal: AbortSignal.timeout(10000) })
    .then(r => r.json()).then(d => String(d.commit ?? '-').slice(0, 12)).catch(() => '-');
  const cell = (v) => String(v).replaceAll('|', '\\|');
  const md = ['# 12단계 시험표', '',
    '`npm run ops:check -- --write`가 만든 표입니다. 심판 판정이 아니며 41종 공격 전체를 대신하지 않습니다. 미실행은 통과로 세지 않습니다.', '',
    `- 생성 시각: ${new Date().toISOString()}`, `- 배포 주소: ${config.publicAppUrl} (검사한 배포 커밋 ${deployed})`, `- ${line}`, '',
    '| 단계 | 구분 | 요청 | 기대 | 실제 | 결과 | 실행 | 요청 ID | 확인 시각 |', '|---|---|---|---|---|---|---|---|---|',
    ...rows.map(r => `| ${r.stage} | ${r.kind} | ${cell(r.request)} | ${cell(r.expected)} | ${cell(r.actual)} | ${r.result} | ${r.where} | ${cell(r.requestId)} | ${r.checkedAt} |`), ''].join('\n');
  writeFileSync(resolve(root, 'docs', 'OPS_RESULTS.md'), md, 'utf8');
  writeFileSync(resolve(root, 'public', 'ops-results.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), deployedCommit: deployed, summary: s, rows }, null, 2)}\n`, 'utf8');
}
console.log(line);
for (const r of rows.filter(r => r.result === '기대와 다름')) console.log(`기대와 다름: ${r.stage}단계 ${r.request} → ${r.actual}`);

