// Shared reader and responder for the xdr-03..06 modules. decide.mjs files never import this.
import { appendFile, readFile } from 'node:fs/promises';
import { isIP, SocketAddress } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ALERT_LOG = new URL('./alerts.log', import.meta.url);
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/;
const ACCOUNT = /^[a-z][a-z0-9-]{0,31}$/;
const ALERT_ID = /^[a-z]{1,12}-\d{1,12}$/i;
const SECRET = /(?:password|passwd|pwd|token|secret|api[ _-]?key|private[ _-]?key|authorization|credential|비밀번호|토큰|개인키|비밀키)["']?\s*[:=]|\b(?:Bearer|Basic)\s+\S+|-----BEGIN [^-]*PRIVATE KEY-----|\b[A-Za-z0-9_+/=-]{24,}\b/iu;

export function canonicalAddress(address) {
  if (typeof address !== 'string') return null;
  const version = isIP(address);
  if (version === 0) return null;
  return new SocketAddress({ address, family: version === 4 ? 'ipv4' : 'ipv6' }).address;
}

export const accountOf = (value) => (typeof value === 'string' && ACCOUNT.test(value) ? value : null);

// Only time, source address, account, rule level and description leave the reader.
export async function readAlerts(moduleKey) {
  const fixture = JSON.parse(await readFile(new URL(`./fixtures/${moduleKey}.json`, import.meta.url), 'utf8'));
  if (fixture?.schema !== 'aleph.xdr.fixture.v1' || fixture.moduleKey !== moduleKey || !Array.isArray(fixture.alerts)) {
    throw new Error(`${moduleKey} 경보 묶음 형식이 아닙니다.`);
  }
  return fixture.alerts.map(({ timestamp, data, rule } = {}) => {
    const description = typeof rule?.description === 'string' ? rule.description : null;
    return {
      timestamp: typeof timestamp === 'string' && TIMESTAMP.test(timestamp) ? timestamp : null,
      srcip: canonicalAddress(data?.srcip),
      srcuser: accountOf(data?.srcuser),
      level: Number.isInteger(rule?.level) && rule.level >= 0 && rule.level <= 16 ? rule.level : null,
      description: description !== null && SECRET.test(description) ? '[숨김]' : description,
    };
  });
}

export async function printAlertsIfMain(moduleUrl, moduleKey) {
  if (!process.argv[1] || resolve(process.argv[1]) !== fileURLToPath(moduleUrl)) return;
  try {
    for (const alert of await readAlerts(moduleKey)) console.log(JSON.stringify(alert));
  } catch {
    console.error(`${moduleKey} 경보 파일을 읽을 수 없습니다.`);
    process.exitCode = 1;
  }
}

// Logs every alert/block line; returns a deny rule only for block results that name a valid target.
export async function respondWith(alert, result, { target, durationMs, logPath = ALERT_LOG, now = Date.now() }) {
  if (result.action === 'record' || typeof alert?.id !== 'string' || !ALERT_ID.test(alert.id)) return null;
  const observedAt = typeof alert.timestamp === 'string' ? Date.parse(alert.timestamp) : NaN;
  if (!Number.isFinite(observedAt) || !Number.isFinite(now) || now < observedAt) return null;

  const expiresAt = observedAt + durationMs;
  const denyRule = result.action === 'block' && target && now < expiresAt
    ? {
        decision: 'deny',
        ...target,
        evidenceAlertId: alert.id,
        reason: result.reason,
        observedAt: new Date(observedAt).toISOString(),
        expiresAt: new Date(expiresAt).toISOString(),
      }
    : null;

  await appendFile(logPath, `${JSON.stringify({
    alertId: alert.id,
    action: denyRule ? 'block' : 'alert',
    reason: result.reason,
  })}\n`, 'utf8');
  return denyRule;
}

export function ruleIsActive(rule, now = Date.now()) {
  return rule?.decision === 'deny' && now >= Date.parse(rule.observedAt) && now < Date.parse(rule.expiresAt);
}
