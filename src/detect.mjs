// 9단계 탐지 함수입니다. 반 엔진이 검증한 사건만 전달해야 하며, 브라우저가 보낸 사용자 번호는 받지 않습니다.
// 사건마다 at·method·identity.sub 세 값만 읽습니다. 메모 내용·토큰·실명은 저장하거나 출력하지 않습니다.
// 회수는 제안만 하고, 실제 권한 회수와 재접속 차단은 운영 엔진이 맡습니다.
const WINDOW_MS = 10 * 60 * 1000;
const BURST_LIMIT = 120;

export function detect(events) {
  if (!Array.isArray(events)) throw new TypeError('invalid_detection_events');
  const readsBySubject = new Map();
  for (const event of events) {
    const subject = event?.identity?.sub;
    const at = Date.parse(event?.at);
    if (event?.method !== 'GET' || typeof subject !== 'string' || !subject || !Number.isFinite(at)) continue;
    if (!readsBySubject.has(subject)) readsBySubject.set(subject, []);
    readsBySubject.get(subject).push(at);
  }
  // burst_read: 같은 사용자의 GET이 어느 10분 구간(10분 미만 간격)에서든 120건을 넘으면 회수를 제안합니다.
  for (const [subject, times] of readsBySubject) {
    times.sort((a, b) => a - b);
    for (let start = 0, end = 0; end < times.length; end += 1) {
      while (times[end] - times[start] >= WINDOW_MS) start += 1;
      if (end - start + 1 > BURST_LIMIT) {
        return { action: 'propose_revocation', reasonCode: 'burst_read', subject };
      }
    }
  }
  return { action: 'observe' };
}
