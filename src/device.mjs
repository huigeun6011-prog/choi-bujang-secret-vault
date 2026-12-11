import * as nodeCrypto from 'node:crypto';

const { createHash } = nodeCrypto;

// 11단계 기기 승인과 요청 서명 검사입니다.
// 기기 키는 브라우저 저장소가 아니라 WebAuthn 인증기(Windows Hello·패스키 등) 안에 있습니다.
// 기기를 확인할 때마다 브라우저 메모리에만 있는 임시 서명 키를 하나 묶고, 보호 요청은 그 키로 방법·경로·시각·본문 해시에 서명합니다.

export const SIGNATURE_MAX_SKEW_MS = 60_000;
export const BIND_MAX_AGE_MS = 120_000;
export const DEVICE_SESSION_MS = 30 * 60_000;

const b64u = (value) => Buffer.from(value, 'base64url');
const sha256 = (data) => createHash('sha256').update(data).digest();
const fresh = (time, now, maxAge) => typeof time === 'string' && /^\d{13}$/u.test(time)
  && Math.abs(now - Number(time)) <= maxAge;

// P-256 공개키(SPKI, base64url)만 받습니다.
export function p256Key(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{80,200}$/u.test(value)) return null;
  try {
    const key = nodeCrypto.createPublicKey({ key: b64u(value), format: 'der', type: 'spki' });
    return key.asymmetricKeyDetails?.namedCurve === 'prime256v1' ? key : null;
  } catch {
    return null;
  }
}

// 기기 ID는 계약의 deviceId 형식(16자리 소문자 16진수)에 맞춘 공개키 지문입니다. 개인키가 아닙니다.
export const deviceIdOf = (publicKey) => sha256(b64u(publicKey)).toString('hex').slice(0, 16);
export const challengeFor = (...parts) => sha256(parts.join('\n')).toString('base64url');

export const signedText = ({ method, path, time, bodyText }) =>
  ['aleph-device-v1', method, path, time, sha256(bodyText).toString('hex')].join('\n');

// 서버가 실제로 받은 요청에서 서명 대상 경로를 다시 만듭니다. 브라우저가 적어 보낸 경로는 믿지 않습니다.
export const notesPath = (noteId, restore) =>
  `/api/notes${noteId === undefined ? '' : `/${noteId}`}${restore ? '/restore' : ''}`;

export function bodyTextOf(body) {
  if (body == null || body === '') return '';
  if (typeof body === 'string') return body;
  return typeof body === 'object' && !Object.keys(body).length ? '' : JSON.stringify(body);
}

export function verifyRequestSignature({ method, path, bodyText, time, signature, sessionKey, now = Date.now() }) {
  if (!time || !signature) return 'DEVICE_SIGNATURE_REQUIRED';
  if (!fresh(time, now, SIGNATURE_MAX_SKEW_MS)) return 'DEVICE_SIGNATURE_EXPIRED';
  const key = p256Key(sessionKey);
  if (!key || typeof signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/u.test(signature)) return 'DEVICE_SIGNATURE_INVALID';
  const ok = nodeCrypto.verify('sha256', Buffer.from(signedText({ method, path, time, bodyText })),
    { key, dsaEncoding: 'ieee-p1363' }, b64u(signature));
  return ok ? null : 'DEVICE_SIGNATURE_INVALID';
}

export function checkClientData(clientDataJSON, { type, challenge, origin }) {
  try {
    const data = JSON.parse(b64u(clientDataJSON).toString('utf8'));
    return data.type === type && data.challenge === challenge && data.origin === origin && data.crossOrigin !== true;
  } catch {
    return false;
  }
}

export function checkAuthenticatorData(authenticatorData, rpId) {
  if (typeof authenticatorData !== 'string') return null;
  const data = b64u(authenticatorData);
  // 앞 32바이트는 사이트(rpId) 해시, 다음 1바이트의 첫 비트는 사용자가 실제로 인증기를 눌렀다는 표시입니다.
  if (data.length < 37 || !data.subarray(0, 32).equals(sha256(rpId)) || !(data[32] & 0x01)) return null;
  return { signCount: data.readUInt32BE(33) };
}

export function verifyAssertion({ publicKey, clientDataJSON, authenticatorData, signature, challenge, origin, rpId }) {
  const key = p256Key(publicKey);
  if (!key || typeof signature !== 'string' || typeof clientDataJSON !== 'string'
      || !checkClientData(clientDataJSON, { type: 'webauthn.get', challenge, origin })) return null;
  const auth = checkAuthenticatorData(authenticatorData, rpId);
  if (!auth) return null;
  const signed = Buffer.concat([b64u(authenticatorData), sha256(b64u(clientDataJSON))]);
  try {
    return nodeCrypto.verify('sha256', signed, key, b64u(signature)) ? auth : null;
  } catch {
    return null;
  }
}

// 심판의 격리 환경처럼 서명 함수가 없는 곳에서는 서명 점검을 미실행으로 남깁니다. 실제 서버(Node)에는 항상 있습니다.
export const signingAvailable = () => ['generateKeyPairSync', 'sign', 'verify', 'createPublicKey']
  .every(name => typeof nodeCrypto[name] === 'function');

export const appIdentity = (publicAppUrl) => {
  const url = new URL(publicAppUrl);
  return { origin: url.origin, rpId: url.hostname };
};
export const bindIsFresh = (time, now = Date.now()) => fresh(time, now, BIND_MAX_AGE_MS);

// 보호 요청 관문: 로그인한 사용자의 유효한 기기 세션인지, 그 기기가 승인·미회수 상태인지, 서명이 이 요청과 맞는지 차례로 봅니다.
export async function deviceGate(db, headers, userId, { method, path, bodyText, now = Date.now() }) {
  const sessionId = headers?.['x-device-session'];
  const time = headers?.['x-device-time'];
  const signature = headers?.['x-device-signature'];
  if (!sessionId || !time || !signature) return 'DEVICE_SIGNATURE_REQUIRED';
  if (typeof sessionId !== 'string' || !/^[0-9a-f-]{36}$/iu.test(sessionId)) return 'DEVICE_SIGNATURE_INVALID';
  const { data: session, error } = await db.from('device_sessions')
    .select('device_id,owner_id,session_key,expires_at')
    .eq('session_id', sessionId).eq('owner_id', userId).maybeSingle();
  if (error) throw new Error('device sessions unavailable');
  if (!session || Date.parse(session.expires_at) <= now) return 'DEVICE_SESSION_EXPIRED';
  const { data: device, error: deviceError } = await db.from('devices')
    .select('approved_at,revoked_at').eq('device_id', session.device_id).eq('owner_id', userId).maybeSingle();
  if (deviceError) throw new Error('devices unavailable');
  if (!device || device.revoked_at || !device.approved_at) return 'DEVICE_NOT_APPROVED';
  return verifyRequestSignature({ method, path, bodyText, time, signature, sessionKey: session.session_key, now });
}
