import { appendFile } from 'node:fs/promises';
import { isIP, SocketAddress } from 'node:net';
import { decide } from './decide.mjs';

const ALERT_LOG = new URL('../alerts.log', import.meta.url);
const BLOCK_DURATION_MS = 15 * 60 * 1000;

function canonicalAddress(address) {
  if (typeof address !== 'string') return null;
  const version = isIP(address);
  if (version === 0) return null;
  return new SocketAddress({ address, family: version === 4 ? 'ipv4' : 'ipv6' }).address;
}

export function matchesDenyRule(rule, verifiedSourceIp, now = Date.now()) {
  return rule?.decision === 'deny'
    && now >= Date.parse(rule.observedAt)
    && now < Date.parse(rule.expiresAt)
    && canonicalAddress(verifiedSourceIp) === rule.sourceIp;
}

export async function respond(alert, { logPath = ALERT_LOG, now = Date.now() } = {}) {
  const result = decide(alert);
  if (result.action === 'record' || typeof alert?.id !== 'string'
      || !/^[a-z]{1,12}-\d{1,12}$/i.test(alert.id)) return null;

  const observedAt = typeof alert.timestamp === 'string' ? Date.parse(alert.timestamp) : NaN;
  if (!Number.isFinite(observedAt) || !Number.isFinite(now) || now < observedAt) return null;

  const sourceIp = canonicalAddress(alert.data?.srcip);
  const expiresAt = observedAt + BLOCK_DURATION_MS;
  const denyRule = result.action === 'block' && sourceIp && now < expiresAt
    ? {
        decision: 'deny',
        sourceIp,
        evidenceAlertId: alert.id,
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
