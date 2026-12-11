// 10단계 안전 정책 사본 도구입니다. 판정기 규칙, allowedRoutes, DB 접근 정책 SQL을 사본과 해시로 남깁니다.
// 되돌리기는 시험 정책(policy-test/)에만 적용하며 실제 운영 파일은 건드리지 않습니다.
//   node scripts/policy-backup.mjs snapshot [--force]  검증용 사본과 해시 만들기
//   node scripts/policy-backup.mjs simulate            시험 사본을 만들고 규칙 한 줄을 일부러 바꾸기
//   node scripts/policy-backup.mjs diff                검증한 사본과 시험 정책의 차이 보기
//   node scripts/policy-backup.mjs restore [--yes]     바뀔 항목을 보여 주고, --yes일 때만 시험 정책을 되돌리기
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const backupDir = join(root, 'policy-backup');
const testDir = join(root, 'policy-test');
const manifestPath = join(backupDir, 'manifest.json');
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/gu, '\n');

// 운영 저장소에서 안전 정책만 골라 { 사본 경로: 내용 }으로 읽습니다.
export function livePolicy() {
  const files = { 'src/decider.mjs': read(join(root, 'src', 'decider.mjs')) };
  const { allowedRoutes } = JSON.parse(read(join(root, 'aleph.config.json')));
  files['allowedRoutes.json'] = `${JSON.stringify(allowedRoutes, null, 2)}\n`;
  for (const name of readdirSync(join(root, 'supabase', 'migrations')).filter(n => n.endsWith('.sql')).sort()) {
    files[`supabase/migrations/${name}`] = read(join(root, 'supabase', 'migrations', name));
  }
  return files;
}

function readTree(dir, paths) {
  return Object.fromEntries(paths.map(path => [path, existsSync(join(dir, path)) ? read(join(dir, path)) : null]));
}

function writeTree(dir, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text, 'utf8');
  }
}

// 사본이 없거나 하나라도 해시가 맞지 않으면 중단합니다.
export function verifiedBackup() {
  if (!existsSync(manifestPath)) throw new Error('검증한 정책 사본이 없습니다. snapshot을 먼저 실행하세요.');
  const manifest = JSON.parse(read(manifestPath));
  const files = readTree(join(backupDir, 'files'), Object.keys(manifest.files));
  for (const [path, hash] of Object.entries(manifest.files)) {
    if (files[path] === null || sha256(files[path]) !== hash) throw new Error(`정책 사본 해시가 맞지 않습니다: ${path}`);
  }
  return { manifest, files };
}

// 줄 단위로 사본에만 있는 줄(-)과 시험 정책에만 있는 줄(+)을 보여 줍니다.
export function policyDiff(expected, actual) {
  const changes = [];
  for (const path of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    const before = expected[path] ?? null;
    const after = actual[path] ?? null;
    if (before === after) continue;
    const a = (before ?? '').split('\n');
    const b = (after ?? '').split('\n');
    changes.push({
      path,
      status: before === null ? 'added' : after === null ? 'missing' : 'changed',
      removed: a.filter(line => !b.includes(line)),
      added: b.filter(line => !a.includes(line)),
    });
  }
  return changes;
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
