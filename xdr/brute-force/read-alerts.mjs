import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtureUrl = new URL('../fixtures/brute-force.json', import.meta.url);
const timestampFormat = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/;
const credentialAssignment = /(?:password|passwd|pwd|token|secret|api[ _-]?key|private[ _-]?key|authorization|credential|비밀번호|토큰|개인키|비밀키)["']?\s*[:=]/iu;
const credentialValue = /(?:\b(?:Bearer|Basic)\s+\S+|-----BEGIN [^-]*PRIVATE KEY-----|\b[A-Za-z0-9_+/=-]{24,}\b)/i;

function safeDescription(description) {
  if (typeof description !== 'string') return null;
  if (credentialAssignment.test(description) || credentialValue.test(description)) return '[숨김]';
  return description;
}

export async function readAlerts() {
  const fixture = JSON.parse(await readFile(fixtureUrl, 'utf8'));
  if (fixture?.schema !== 'aleph.xdr.fixture.v1' || fixture.moduleKey !== 'brute-force' || !Array.isArray(fixture.alerts)) {
    throw new Error('무차별 로그인 경보 묶음 형식이 아닙니다.');
  }

  return fixture.alerts.map((alert) => {
    const { timestamp, data, rule } = alert ?? {};
    return {
      timestamp: typeof timestamp === 'string' && timestampFormat.test(timestamp) ? timestamp : null,
      srcip: typeof data?.srcip === 'string' && isIP(data.srcip) ? data.srcip : null,
      srcuser: typeof data?.srcuser === 'string' && /^user\d{2}$/.test(data.srcuser) ? data.srcuser : null,
      level: Number.isInteger(rule?.level) && rule.level >= 0 && rule.level <= 16 ? rule.level : null,
      description: safeDescription(rule?.description),
    };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    for (const alert of await readAlerts()) console.log(JSON.stringify(alert));
  } catch {
    console.error('무차별 로그인 경보 파일을 읽을 수 없습니다.');
    process.exitCode = 1;
  }
}
