// ALEPH SDP 엔진이 확인한 요청만 받는 학생 판정기입니다.
// 요청 본문의 userId, role, 기기 키, 토큰을 별도로 믿거나 저장하지 마세요.
export const RULE_IDS = Object.freeze(['device_registered', 'resource_zone', 'step_up_required']);

// shortcut: 기준선은 로컬 예시(3시, 20건)를 보고 정한 값입니다. 심판 판정을 보고 조정합니다.
const UNUSUAL_HOURS = new Set([0, 1, 2, 3, 4, 5]);
const BURST_EVENT_COUNT = 10;
const STEP_UP_MAX_AGE_SECONDS = 300;

// 8단계 구역: 서비스별로 허용하는 정확한 경로 모양만 적습니다. 여기 없는 서비스·경로(강사 자료 포함)는 모두 거부합니다.
// 메모 주인 비교는 판정기가 아니라 api/notes.js에서 합니다.
// shortcut: 반 공지의 서비스 이름(notices)은 계약에 없어 짐작한 값입니다. 운영 계약이 나오면 맞춥니다.
const ZONES = {
  // 10단계: 메모 한 건 복구도 ID를 고르는 경로로만 허용합니다. 소유자·해시 대조는 api/notes.js가 합니다.
  notes: new Set(['GET /notes/:id', 'PUT /notes/:id', 'DELETE /notes/:id', 'POST /notes/:id/restore']),
  notices: new Set(['GET /notices', 'GET /notices/:id']),
};

const respond = (request, decision, reasonCode, ruleId) => ({
  schema: 'aleph.decision.v1',
  requestId: request.requestId,
  decision,
  reasonCode,
  ruleIds: [ruleId],
});

// 엔진이 넘긴 정확한 경로 모양만 봅니다. /api 접두어는 같은 경로로 취급하고, 쿼리로 기능을 고르는 요청은 거부합니다.
function inZone(request) {
  const routes = Object.hasOwn(ZONES, request.service) ? ZONES[request.service] : null;
  if (!routes || typeof request.route !== 'string') return false;
  if (request.queryLength !== 0) return false;
  const route = request.route.replace(/^([A-Z]+) \/api\//u, '$1 /');
  return routes.has(route) && route.startsWith(`${request.method} `);
}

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
  // 8단계: 구역 밖 서비스·경로·동작은 신호와 상관없이 거부합니다.
  if (!inZone(request)) {
    return respond(request, 'deny', 'route_not_allowed', 'resource_zone');
  }
  // 7단계: 이상 신호가 하나라도 있으면 영구 차단 대신 최근 재인증을 요구합니다.
  if (anomalies(request).length > 0 && !freshStepUp(request.stepUp)) {
    return respond(request, 'step_up', 'step_up_required', 'step_up_required');
  }
  return respond(request, 'allow', 'approved', 'device_registered');
}
