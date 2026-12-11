import assert from 'node:assert/strict';
import test from 'node:test';
import { opsSummary } from '../src/ops.mjs';

// 가짜 테이블로 작전실 요약이 자기 기록만 세고 본문을 내보내지 않는지 확인합니다.
const tables = {
  devices: [
    { owner_id: 'u', device_id: 'aaaaaaaaaaaaaaaa', created_at: '1', approved_at: '2', revoked_at: null },
    { owner_id: 'u', device_id: 'bbbbbbbbbbbbbbbb', created_at: '3', approved_at: '4', revoked_at: '5' },
    { owner_id: 'other', device_id: 'cccccccccccccccc', created_at: '6', approved_at: null, revoked_at: null },
  ],
  notes_backup: [
    { owner_id: 'u', note_id: 'n1', kind: 'write', backed_up_at: '2026-12-11T01:00:00Z', content: '본문' },
    { owner_id: 'u', note_id: 'n1', kind: 'restore', backed_up_at: '2026-12-11T02:00:00Z', content: '본문' },
    { owner_id: 'other', note_id: 'n2', kind: 'write', backed_up_at: '2026-12-11T03:00:00Z', content: '본문' },
  ],
};
const db = { from(name) {
  const f = {};
  const q = { select: () => q, order: () => q, eq: (k, v) => { f[k] = v; return q; },
    then: (ok) => ok({ data: tables[name].filter(r => Object.entries(f).every(([k, v]) => r[k] === v)), error: null }) };
  return q;
} };

test('작전실 요약은 자기 기기·사본만 세고 본문을 담지 않는다', async () => {
  const o = await opsSummary(db, 'u', { noteId: 'n1', ownerId: 'u' });
  assert.deepEqual(o.revocation.devices.map(d => d.state), ['approved', 'revoked']);
  assert.deepEqual(o.restore, { versions: 2, notes: 1, writes: 1, restores: 1, lastRestoreAt: '2026-12-11T02:00:00Z', fixedTarget: 'n1' });
  assert.equal(JSON.stringify(o).includes('본문'), false);
  assert.deepEqual(o.decider.ruleIds, ['device_registered', 'resource_zone', 'step_up_required']);
});
