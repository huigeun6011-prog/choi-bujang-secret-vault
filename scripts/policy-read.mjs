// 10단계 안전 정책 사본을 읽기만 하는 부분입니다. 제출 묶음(심판 격리 환경)이 이 파일만 불러옵니다.
// 파일은 readFileSync로 읽고, 정책 SQL 목록은 git이 추적하는 파일에서 가져옵니다. 쓰기 기능은 scripts/policy-backup.mjs에 있습니다.
import { execFileSync } from 'node:child_process';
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

const migrationNames = () => execFileSync('git', ['-C', root, 'ls-files', '--', 'supabase/migrations'], {
  encoding: 'utf8', timeout: 5000, windowsHide: true,
}).split(/\r?\n/u).filter(name => name.endsWith('.sql')).map(name => name.split('/').pop()).sort();

// 운영 저장소에서 안전 정책만 골라 { 사본 경로: 내용 }으로 읽습니다.
export function livePolicy() {
  const files = { 'src/decider.mjs': read(join(root, 'src', 'decider.mjs')) };
  const { allowedRoutes } = JSON.parse(read(join(root, 'aleph.config.json')));
  files['allowedRoutes.json'] = `${JSON.stringify(allowedRoutes, null, 2)}\n`;
  for (const name of migrationNames()) files[`supabase/migrations/${name}`] = read(join(root, 'supabase', 'migrations', name));
  return files;
}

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
