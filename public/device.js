// 11단계 기기 확인 (브라우저 쪽)
// 기기 키는 WebAuthn 인증기 안에 있고, 요청 서명용 임시 키는 이 변수(메모리)에만 있습니다.
// localStorage·sessionStorage·IndexedDB·쿠키 어디에도 키나 기기 세션을 넣지 않으므로 새로고침하면 다시 확인해야 합니다.
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))
  .replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
const fromB64u = (text) => Uint8Array.from(atob(text.replace(/-/gu, '+').replace(/_/gu, '/')), c => c.charCodeAt(0));
const sha256 = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
const hex = (buf) => [...buf].map(b => b.toString(16).padStart(2, '0')).join('');

let session;

export const hasDeviceSession = () => Boolean(session && Date.parse(session.expiresAt) > Date.now() + 5000);
export const clearDeviceSession = () => { session = undefined; };
export const webauthnAvailable = () => Boolean(window.PublicKeyCredential && navigator.credentials);

async function post(data) {
  const response = await fetch('/api/device', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}

export async function deviceStatus() {
  const response = await fetch('/api/device');
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('기기 상태를 확인할 수 없습니다.');
  return response.json();
}

export async function registerDevice() {
  const time = String(Date.now());
  const credential = await navigator.credentials.create({ publicKey: {
    challenge: await sha256(`aleph-device-register\n${time}`),
    rp: { name: 'BYTE BACK 내 자료실', id: location.hostname },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: '내 자료실 기기', displayName: '내 자료실 기기' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { userVerification: 'preferred', residentKey: 'discouraged' },
    attestation: 'none', timeout: 60000,
  } });
  const r = credential.response;
  return post({
    action: 'register', time, credentialId: b64u(credential.rawId), publicKey: b64u(r.getPublicKey()),
    publicKeyAlgorithm: r.getPublicKeyAlgorithm(), clientDataJSON: b64u(r.clientDataJSON),
    authenticatorData: b64u(r.getAuthenticatorData()),
  });
}

export async function bindDevice(credentialIds) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const sessionKey = b64u(await crypto.subtle.exportKey('spki', pair.publicKey));
  const time = String(Date.now());
  const credential = await navigator.credentials.get({ publicKey: {
    challenge: await sha256(`aleph-device-bind\n${sessionKey}\n${time}`),
    rpId: location.hostname,
    allowCredentials: credentialIds.map(id => ({ type: 'public-key', id: fromB64u(id) })),
    userVerification: 'preferred', timeout: 60000,
  } });
  const r = credential.response;
  const result = await post({
    action: 'bind', time, sessionKey, credentialId: b64u(credential.rawId),
    clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.authenticatorData), signature: b64u(r.signature),
  });
  if (result.status === 200) session = { id: result.data.session, key: pair.privateKey, expiresAt: result.data.expiresAt };
  return result;
}

// 서버와 같은 순서로 방법·경로·시각·본문 해시를 묶어 서명합니다.
export async function signedHeaders(method, path, bodyText) {
  if (!hasDeviceSession()) return null;
  const time = String(Date.now());
  const text = ['aleph-device-v1', method, path, time, hex(await sha256(bodyText))].join('\n');
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, session.key, enc.encode(text));
  return { 'X-Device-Session': session.id, 'X-Device-Time': time, 'X-Device-Signature': b64u(signature) };
}
