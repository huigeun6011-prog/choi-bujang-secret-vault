// The student changes this check as each stage adds an attack to the same app.
// Never return tokens, private keys, real names, or note bodies.
export async function runAttackChecks(config) {
  if (![1, 2, 3, 4, 5, 6, 7].includes(config.step)) throw new Error('이 단계의 점검을 src/attack-check.mjs에 구현해 주세요.');
  let app;
  try {
    app = new URL(config.publicAppUrl);
  } catch {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  if (app.protocol !== 'https:' || app.username || app.password || app.search || app.hash
      || app.pathname !== '/' || app.hostname.endsWith('.example')) {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  if (typeof config.sampleMarker !== 'string' || !config.sampleMarker) throw new Error('가상 메모의 확인 표시를 넣어 주세요.');
  if (config.step >= 3) {
    const response = await fetch(new URL('/api/notes', app), {
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => null);
    const attempts = [{
      attackId: 'login_required',
      expected: '비로그인 요청이 401 또는 403과 JSON 오류를 반환',
      observed: `HTTP ${response.status}, JSON 오류 ${typeof data?.error === 'string' ? '있음' : '없음'}`,
    }];
    if (config.step >= 6) {
      // 로컬 판정기에 가상 요청을 실제로 넣은 결과만 적습니다. 심판 판정이 아닙니다.
      const { checkDecider } = await import('../scripts/decider-test.mjs');
      const { decide, RULE_IDS } = await import('./decider.mjs');
      const results = await checkDecider({ decide, ruleIds: RULE_IDS });
      attempts.push({
        attackId: 'unregistered_device_local_fixture',
        expected: '로컬 가상 요청에서 등록 기기 allow, 미등록 기기 deny, 7단계부터 복합 이상 step_up·재인증 후 allow',
        observed: results.map(item => `${item.name}: ${item.passed ? '통과' : '확인 필요'}`).join(', '),
      });
    }
    return attempts;
  }
  const response = await fetch(new URL('/data.json', app), {
    redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  if (config.step === 2) {
    return [{
      attackId: 'static_note_file_removed',
      expected: '최신 배포에서 /data.json이 HTTP 404 응답을 반환',
      observed: `/data.json 응답 HTTP ${response.status}`,
    }];
  }
  let visible = false;
  if (response.ok) {
    try {
      const data = await response.json();
      visible = data?.sampleMarker === config.sampleMarker && Array.isArray(data.notes)
        && data.notes.length > 0;
    } catch {
      // A non-JSON response is a failed check, not a successful deployment.
    }
  }
  return [{ attackId: 'anonymous_note_read', expected: '비로그인 화면에서 가상 메모를 확인',
    observed: visible ? '비로그인 요청에서 공개 가상 메모 확인 표시가 보임' : `비로그인 요청에서 확인 표시가 보이지 않음 (HTTP ${response.status})` }];
}
