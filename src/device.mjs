import { createHash } from 'node:crypto';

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

// 서명 검증은 표준 WebCrypto(globalThis.crypto.subtle)로 합니다. node:crypto에서는 sha256만 씁니다.
// 서명 함수가 없는 격리 환경에서는 검증을 통과시키지 않고(실패로 닫음) 점검 쪽에서 not_run으로 남깁니다.
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };
const ECDSA_SHA256 = { name: 'ECDSA', hash: 'SHA-256' };
export const subtleCrypto = () => {
  try {
    const subtle = globalThis.crypto?.subtle;
    return subtle && typeof subtle.verify === 'function' && typeof subtle.importKey === 'function' ? subtle : null;
  } catch {
    return null;
  }
};
export const signingAvailable = () => Boolean(subtleCrypto());

// P-256 공개키(SPKI, base64url)만 받습니다. 다른 곡선이나 형식이면 null입니다.
export async function p256Key(value) {
  const subtle = subtleCrypto();
  if (!subtle || typeof value !== 'string' || !/^[A-Za-z0-9_-]{80,200}$/u.test(value)) return null;
  try {
    return await subtle.importKey('spki', b64u(value), ECDSA, false, ['verify']);
  } catch {
    return null;
  }
}

// WebAuthn ES256 서명은 DER(SEQUENCE{r,s})이고 WebCrypto는 r||s 64바이트를 받으므로 바꿉니다.
function derToRaw(der) {
  if (der.length < 8 || der[0] !== 0x30) return null;
  let i = der[1] & 0x80 ? 2 + (der[1] & 0x7f) : 2;
  const part = () => {
    if (der[i] !== 0x02) return null;
    const len = der[i + 1];
    let v = der.subarray(i + 2, i + 2 + len);
    i += 2 + len;
    while (v.length > 32 && v[0] === 0) v = v.subarray(1);
    if (!v.length || v.length > 32) return null;
    const out = Buffer.alloc(32);
    v.copy(out, 32 - v.length);
    return out;
  };
  const r = part();
  const s = part();
  return r && s && i === der.length ? Buffer.concat([r, s]) : null;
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

export async function verifyRequestSignature({ method, path, bodyText, time, signature, sessionKey, now = Date.now() }) {
  if (!time || !signature) return 'DEVICE_SIGNATURE_REQUIRED';
  if (!fresh(time, now, SIGNATURE_MAX_SKEW_MS)) return 'DEVICE_SIGNATURE_EXPIRED';
  if (typeof signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/u.test(signature)) return 'DEVICE_SIGNATURE_INVALID';
  const key = await p256Key(sessionKey);
  if (!key) return 'DEVICE_SIGNATURE_INVALID';
  try {
    const ok = await subtleCrypto().verify(ECDSA_SHA256, key, b64u(signature), Buffer.from(signedText({ method, path, time, bodyText })));
    return ok ? null : 'DEVICE_SIGNATURE_INVALID';
  } catch {
    return 'DEVICE_SIGNATURE_INVALID';
  }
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

export async function verifyAssertion({ publicKey, clientDataJSON, authenticatorData, signature, challenge, origin, rpId }) {
  const key = await p256Key(publicKey);
  if (!key || typeof signature !== 'string' || typeof clientDataJSON !== 'string'
      || !checkClientData(clientDataJSON, { type: 'webauthn.get', challenge, origin })) return null;
  const auth = checkAuthenticatorData(authenticatorData, rpId);
  if (!auth) return null;
  const signed = Buffer.concat([b64u(authenticatorData), sha256(b64u(clientDataJSON))]);
  const raw = derToRaw(b64u(signature));
  if (!raw) return null;
  try {
    return await subtleCrypto().verify(ECDSA_SHA256, key, raw, signed) ? auth : null;
  } catch {
    return null;
  }
}

// 점검용 가상 기기 서명기: WebCrypto로 임시 키를 만들어 서버와 같은 형식으로 서명합니다. 실제 기기 키가 아닙니다.
export async function drillSigner() {
  const subtle = subtleCrypto();
  if (!subtle || typeof subtle.generateKey !== 'function' || typeof subtle.sign !== 'function') return null;
  try {
    const pair = await subtle.generateKey(ECDSA, true, ['sign', 'verify']);
    const sessionKey = Buffer.from(await subtle.exportKey('spki', pair.publicKey)).toString('base64url');
    return { sessionKey, sign: async (request) => Buffer.from(await subtle.sign(ECDSA_SHA256, pair.privateKey,
      Buffer.from(signedText(request)))).toString('base64url') };
  } catch {
    return null;
  }
}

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
