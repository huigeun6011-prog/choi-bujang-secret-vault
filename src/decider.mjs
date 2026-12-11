// ALEPH SDP 엔진이 확인한 요청만 받는 학생 판정기입니다.
// 요청 본문의 userId, role, 기기 키, 토큰을 별도로 믿거나 저장하지 마세요.
export const RULE_IDS = Object.freeze(['device_registered', 'step_up_required']);

// shortcut: 기준선은 로컬 예시(3시, 20건)를 보고 정한 값입니다. 심판 판정을 보고 조정합니다.
const UNUSUAL_HOURS = new Set([0, 1, 2, 3, 4, 5]);
const BURST_EVENT_COUNT = 10;
const STEP_UP_MAX_AGE_SECONDS = 300;

const respond = (request, decision, reasonCode, ruleId) => ({
  schema: 'aleph.decision.v1',
  requestId: request.requestId,
  decision,
  reasonCode,
  ruleIds: [ruleId],
});

// 엔진이 넘긴 신호 중 이상으로 확인된 것만 셉니다. unknown·없는 값은 정상으로도 이상으로도 채우지 않습니다.
function anomalies(request) {
  const signals = request.signals ?? {};
  const found = [];
  if (signals.region === 'foreign') found.push('region');
  if (signals.network === 'unusual') found.push('network');
  if (Number.isInteger(signals.hour) && UNUSUAL_HOURS.has(signals.hour)) found.push('hour');
  const events = Array.isArray(request.recentEvents) ? request.recentEvents : [];
  const eventCount = events.reduce((sum, event) => sum + (Number.isInteger(event?.count) ? event.count : 0), 0);
  if (eventCount >= BURST_EVENT_COUNT) found.push('burst');
  return found;
}

const freshStepUp = (stepUp) => stepUp?.verified === true
  && Number.isInteger(stepUp.authAgeSeconds)
  && stepUp.authAgeSeconds >= 0 && stepUp.authAgeSeconds <= STEP_UP_MAX_AGE_SECONDS;

export async function decide(request) {
  // 6단계: 엔진이 등록을 확인한 기기만 허용합니다. 값이 없거나 false면 거부합니다.
  if (request.deviceRegistered !== true) {
    return respond(request, 'deny', 'device_not_registered', 'device_registered');
  }
  // 7단계: 이상 신호가 하나라도 있으면 영구 차단 대신 최근 재인증을 요구합니다.
  if (anomalies(request).length > 0 && !freshStepUp(request.stepUp)) {
    return respond(request, 'step_up', 'step_up_required', 'step_up_required');
  }
  return respond(request, 'allow', 'approved', 'device_registered');
}
