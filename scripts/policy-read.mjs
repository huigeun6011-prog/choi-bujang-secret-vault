// 10단계 안전 정책 사본을 읽기만 하는 부분입니다. 제출 묶음(심판 격리 환경)이 이 파일만 불러옵니다.
// 심판 격리 환경에서 쓸 수 있도록 node:fs의 readFileSync만 씁니다. 폴더 목록 읽기는 scripts/policy-backup.mjs(CLI)가 맡습니다. 쓰기 기능은 scripts/policy-backup.mjs에 있습니다.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const backupDir = join(root, 'policy-backup');
export const manifestPath = join(backupDir, 'manifest.json');
export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
export const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/gu, '\n');
const readOrNull = (path) => { try { return read(path); } catch { return null; } };

// 운영 저장소에서 안전 정책만 골라 { 사본 경로: 내용 }으로 읽습니다. 정책 SQL은 넘겨받은 파일 이름만 읽고, 없으면 null입니다.
export function livePolicy(migrationNames) {
  const files = { 'src/decider.mjs': read(join(root, 'src', 'decider.mjs')) };
  const { allowedRoutes } = JSON.parse(read(join(root, 'aleph.config.json')));
  files['allowedRoutes.json'] = `${JSON.stringify(allowedRoutes, null, 2)}\n`;
  for (const name of migrationNames) files[`supabase/migrations/${name}`] = readOrNull(join(root, 'supabase', 'migrations', name));
  return files;
}

// 사본에 적힌 정책 SQL 이름입니다. 제출 묶음은 이 목록만 대조하며, 새로 추가된 정책 파일 확인은 하지 않습니다(not_run).
export const backupMigrationNames = (backup) => Object.keys(backup.files)
  .filter(path => path.startsWith('supabase/migrations/')).map(path => path.slice('supabase/migrations/'.length));

export const readTree = (dir, paths) => Object.fromEntries(paths.map(path => [path, readOrNull(join(dir, path))]));

// 사본이 없거나 하나라도 해시가 맞지 않으면 중단합니다.
export function verifiedBackup() {
  const text = readOrNull(manifestPath);
  if (text === null) throw new Error('검증한 정책 사본이 없습니다. snapshot을 먼저 실행하세요.');
  const manifest = JSON.parse(text);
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
