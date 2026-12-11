// 10단계 안전 정책 사본 도구입니다. 판정기 규칙, allowedRoutes, DB 접근 정책 SQL을 사본과 해시로 남깁니다.
// 되돌리기는 시험 정책(policy-test/)에만 적용하며 실제 운영 파일은 건드리지 않습니다.
//   node scripts/policy-backup.mjs snapshot [--force]  검증용 사본과 해시 만들기
//   node scripts/policy-backup.mjs simulate            시험 사본을 만들고 규칙 한 줄을 일부러 바꾸기
//   node scripts/policy-backup.mjs diff                검증한 사본과 시험 정책의 차이 보기
//   node scripts/policy-backup.mjs restore [--yes]     바뀔 항목을 보여 주고, --yes일 때만 시험 정책을 되돌리기
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  backupDir, livePolicy as livePolicyOf, manifestPath, policyDiff, readTree, root, sha256, verifiedBackup,
} from './policy-read.mjs';

// CLI에서는 정책 SQL 폴더 전체를 읽어 새로 추가된 파일까지 사본에 넣습니다.
export const livePolicy = () => livePolicyOf(readdirSync(join(root, 'supabase', 'migrations')).filter(name => name.endsWith('.sql')).sort());
export { policyDiff, verifiedBackup };

const testDir = join(root, 'policy-test');
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/gu, '\n');

function writeTree(dir, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text, 'utf8');
  }
}

const print = (changes) => {
  if (!changes.length) return console.log('차이 없음: 시험 정책이 검증한 사본과 같습니다.');
  for (const change of changes) {
    console.log(`[${change.status}] ${change.path}`);
    for (const line of change.removed) console.log(`  - ${line}`);
    for (const line of change.added) console.log(`  + ${line}`);
  }
};

function main(command, flags) {
  if (command === 'snapshot') {
    if (existsSync(manifestPath) && !flags.includes('--force')) {
      throw new Error('이미 검증한 사본이 있습니다. 새로 만들려면 --force를 붙이세요.');
    }
    const files = livePolicy();
    rmSync(join(backupDir, 'files'), { recursive: true, force: true });
    writeTree(join(backupDir, 'files'), files);
    const manifest = { version: 1, files: Object.fromEntries(Object.entries(files).map(([p, t]) => [p, sha256(t)])) };
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    verifiedBackup();
    console.log(`정책 사본 ${Object.keys(files).length}개와 해시를 policy-backup/에 저장하고 다시 읽어 검증했습니다.`);
    return;
  }
  const { manifest, files } = verifiedBackup();
  const paths = Object.keys(manifest.files);
  if (command === 'simulate') {
    rmSync(testDir, { recursive: true, force: true });
    writeTree(testDir, files);
    const target = join(testDir, 'src', 'decider.mjs');
    const original = read(target);
    const tampered = original.replace('if (request.deviceRegistered !== true) {', 'if (false) { // 침공 흉내: 기기 확인을 껐습니다');
    if (tampered === original) throw new Error('시험 사본에서 바꿀 기기 규칙 줄을 찾지 못했습니다.');
    writeFileSync(target, tampered, 'utf8');
    console.log('시험 정책 policy-test/를 만들고 src/decider.mjs의 기기 규칙 한 줄을 일부러 바꿨습니다.');
    print(policyDiff(files, readTree(testDir, paths)));
    return;
  }
  if (!existsSync(testDir)) throw new Error('시험 정책이 없습니다. simulate를 먼저 실행하세요.');
  const changes = policyDiff(files, readTree(testDir, paths));
  if (command === 'diff') return print(changes);
  if (command === 'restore') {
    console.log(`되돌릴 버전: 검증한 정책 사본 (파일 ${paths.length}개, 해시 확인됨)`);
    console.log('바뀔 항목:');
    print(changes);
    if (!changes.length) return;
    if (!flags.includes('--yes')) return console.log('실행하지 않았습니다. 위 항목을 확인한 뒤 --yes를 붙여 다시 실행하세요.');
    // 바뀐 파일만 사본으로 되돌리고, 시험 폴더의 다른 파일은 그대로 둡니다.
    writeTree(testDir, Object.fromEntries(changes.map(change => [change.path, files[change.path]])));
    const left = policyDiff(files, readTree(testDir, paths));
    if (left.length) throw new Error('되돌린 뒤에도 차이가 남았습니다.');
    console.log(`시험 정책 ${changes.length}개 파일을 검증한 사본으로 되돌렸고, 다시 대조해 차이가 없습니다.`);
    return;
  }
  throw new Error('명령은 snapshot, simulate, diff, restore 중 하나입니다.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv[2], process.argv.slice(3));
  } catch (error) {
    console.error(`정책 사본 도구 중단: ${error.message}`);
    process.exitCode = 1;
  }
}
