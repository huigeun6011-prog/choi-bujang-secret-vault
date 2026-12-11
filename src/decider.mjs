// ALEPH SDP 엔진이 확인한 요청만 받는 학생 판정기입니다.
// 요청 본문의 userId, role, 기기 키, 토큰을 별도로 믿거나 저장하지 마세요.
export const RULE_IDS = Object.freeze(['device_registered']);

const respond = (request, decision, reasonCode) => ({
  schema: 'aleph.decision.v1',
  requestId: request.requestId,
  decision,
  reasonCode,
  ruleIds: ['device_registered'],
});

export async function decide(request) {
  // 6단계: 엔진이 등록을 확인한 기기만 허용합니다. 값이 없거나 false면 거부합니다.
  if (request.deviceRegistered === true) {
    return respond(request, 'allow', 'approved');
  }
  return respond(request, 'deny', 'device_not_registered');
}
