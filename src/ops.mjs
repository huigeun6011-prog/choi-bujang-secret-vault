import { RULE_IDS } from './decider.mjs';

// 12단계 탈환 작전실 요약입니다. 로그인한 사용자 자신의 기기·사본 기록만 셉니다. 메모 본문·제목은 읽지 않습니다.
// 탐지 사건은 운영 엔진이 이 앱에 전달하지 않으므로 규칙만 보여 주고 "엔진 미연결"로 표시합니다.
export async function opsSummary(db, userId, restoreTarget) {
  const [devices, versions] = await Promise.all([
    db.from('devices').select('device_id,created_at,approved_at,revoked_at').eq('owner_id', userId).order('created_at'),
    db.from('notes_backup').select('note_id,kind,backed_up_at').eq('owner_id', userId),
  ]);
  if (devices.error || versions.error) throw new Error('ops summary unavailable');
  const rows = versions.data;
  const restores = rows.filter(r => r.kind === 'restore').map(r => r.backed_up_at).sort();
  return {
    decider: { ruleIds: [...RULE_IDS], source: 'src/decider.mjs' },
    detection: { rule: 'burst_read', window: '10분', threshold: '같은 사용자 GET 121건 이상', source: 'src/detect.mjs',
      engineEvents: '미연결 (운영 엔진의 사건 전달·회수는 이 앱에 연결되지 않음)' },
    revocation: {
      devices: devices.data.map(d => ({ deviceId: d.device_id,
        state: d.revoked_at ? 'revoked' : d.approved_at ? 'approved' : 'pending',
        approvedAt: d.approved_at, revokedAt: d.revoked_at })),
    },
    restore: {
      versions: rows.length, notes: new Set(rows.map(r => r.note_id)).size,
      writes: rows.filter(r => r.kind !== 'restore').length, restores: restores.length,
      lastRestoreAt: restores.at(-1) ?? null,
      fixedTarget: restoreTarget?.ownerId === userId ? restoreTarget.noteId : '이 계정 대상 아님',
    },
  };
}
