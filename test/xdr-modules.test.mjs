import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const MODULES = ['known-cve', 'persistence', 'privilege', 'exfiltration'];
const root = new URL('../xdr/', import.meta.url);

for (const moduleKey of MODULES) {
  test(`${moduleKey}: 정상 이벤트는 막지 않고, 차단만 만료 있는 거부 규칙이 됩니다`, async () => {
    const source = await readFile(new URL(`${moduleKey}/decide.mjs`, root), 'utf8');
    assert.doesNotMatch(source, /^\s*import\b|\bimport\s*\(|require\(/m);

    const { alerts } = JSON.parse(await readFile(new URL(`fixtures/${moduleKey}.json`, root), 'utf8'));
    const { decide } = await import(new URL(`${moduleKey}/decide.mjs`, root));
    const { respond, matchesDenyRule } = await import(new URL(`${moduleKey}/respond.mjs`, root));
    const { readAlerts } = await import(new URL(`${moduleKey}/read-alerts.mjs`, root));
    assert.equal((await readAlerts()).length, alerts.length);

    const dir = await mkdtemp(join(tmpdir(), 'xdr-'));
    const logPath = join(dir, 'alerts.log');
    try {
      let blocks = 0;
      let logged = 0;
      for (const alert of alerts) {
        const result = decide(alert);
        const expected = result.confidence >= 0.85 ? 'block' : result.confidence >= 0.5 ? 'alert' : 'record';
        assert.equal(result.action, expected, alert.id);
        if (alert.rule.level <= 3) assert.equal(result.action, 'record', `${alert.id} 정상 이벤트`);

        const now = Date.parse(alert.timestamp) + 1000;
        const rule = await respond(alert, { logPath, now });
        if (result.action !== 'record') logged += 1;
        assert.equal(Boolean(rule), result.action === 'block', alert.id);
        if (rule) {
          blocks += 1;
          assert.equal(rule.evidenceAlertId, alert.id);
          assert.ok(Date.parse(rule.expiresAt) > now);
          const target = rule.sourceIp ?? rule.device ?? rule.account ?? rule.destinationIp;
          assert.equal(matchesDenyRule(rule, target, now), true);
          assert.equal(matchesDenyRule(rule, target, Date.parse(rule.expiresAt)), false);
        }
      }
      assert.ok(blocks > 0);
      const lines = (await readFile(logPath, 'utf8')).trim().split('\n');
      assert.equal(lines.length, logged);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}
