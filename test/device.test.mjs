import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import test from 'node:test';
import {
  challengeFor, deviceGate, deviceIdOf, signedText, verifyAssertion, verifyRequestSignature,
} from '../src/device.mjs';

// 브라우저와 인증기를 node 키로 흉내 냅니다. 실제 기기·계정·비밀값은 쓰지 않습니다.
const sha = (data) => createHash('sha256').update(data).digest();
const newKey = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return { privateKey, spki: publicKey.export({ format: 'der', type: 'spki' }).toString('base64url') };
};
const signRequest = (key, req) => sign('sha256', Buffer.from(signedText(req)),
  { key: key.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');

export function fakeDeviceDb({ approved = true, revoked = false, expired = false, sessionKey }) {
  const tables = {
    device_sessions: [{ session_id: '11111111-1111-4111-8111-111111111111', device_id: 'abcdef0123456789',
      owner_id: 'user-1', session_key: sessionKey,
      expires_at: new Date(Date.now() + (expired ? -1000 : 600000)).toISOString() }],
    devices: [{ device_id: 'abcdef0123456789', owner_id: 'user-1',
      approved_at: approved ? '2026-12-11T00:00:00Z' : null, revoked_at: revoked ? '2026-12-11T01:00:00Z' : null }],
  };
  return { from(name) {
    const filters = {};
    const query = { select: () => query, eq: (k, v) => { filters[k] = v; return query; },
      maybeSingle: () => Promise.resolve({ data: tables[name]
        .find(row => Object.entries(filters).every(([k, v]) => row[k] === v)) ?? null, error: null }) };
    return query;
  } };
}

const session = newKey();
const base = { method: 'PUT', path: '/api/notes/942633a4-9c1a-4c82-b0fb-e78d2b06e1b9', bodyText: '{"title":"a","body":"b"}' };
const headersFor = (req, key = session, time = String(Date.now())) => ({
  'x-device-session': '11111111-1111-4111-8111-111111111111', 'x-device-time': time,
  'x-device-signature': signRequest(key, { ...req, time }),
});

test('서명한 그대로의 요청만 통과', async () => {
  const db = fakeDeviceDb({ sessionKey: session.spki });
  assert.equal(await deviceGate(db, headersFor(base), 'user-1', base), null);
});

test('서명 없는 보호 요청은 거부', async () => {
  const db = fakeDeviceDb({ sessionKey: session.spki });
  assert.equal(await deviceGate(db, {}, 'user-1', base), 'DEVICE_SIGNATURE_REQUIRED');
});

test('서명 뒤 경로를 바꾸면 거부', async () => {
  const db = fakeDeviceDb({ sessionKey: session.spki });
  const other = { ...base, path: '/api/notes/00000000-0000-4000-8000-000000000000' };
  assert.equal(await deviceGate(db, headersFor(base), 'user-1', other), 'DEVICE_SIGNATURE_INVALID');
  assert.equal(await deviceGate(db, headersFor(base), 'user-1', { ...base, method: 'DELETE' }), 'DEVICE_SIGNATURE_INVALID');
});

test('서명 뒤 본문을 바꾸면 거부', async () => {
  const db = fakeDeviceDb({ sessionKey: session.spki });
  const changed = { ...base, bodyText: '{"title":"a","body":"변조"}' };
  assert.equal(await deviceGate(db, headersFor(base), 'user-1', changed), 'DEVICE_SIGNATURE_INVALID');
});

test('다른 키 서명·오래된 서명·미승인·회수·만료·다른 사용자는 거부', async () => {
  const db = fakeDeviceDb({ sessionKey: session.spki });
  assert.equal(await deviceGate(db, headersFor(base, newKey()), 'user-1', base), 'DEVICE_SIGNATURE_INVALID');
  assert.equal(await deviceGate(db, headersFor(base, session, String(Date.now() - 120000)), 'user-1', base), 'DEVICE_SIGNATURE_EXPIRED');
  assert.equal(await deviceGate(fakeDeviceDb({ approved: false, sessionKey: session.spki }), headersFor(base), 'user-1', base), 'DEVICE_NOT_APPROVED');
  assert.equal(await deviceGate(fakeDeviceDb({ revoked: true, sessionKey: session.spki }), headersFor(base), 'user-1', base), 'DEVICE_NOT_APPROVED');
  assert.equal(await deviceGate(fakeDeviceDb({ expired: true, sessionKey: session.spki }), headersFor(base), 'user-1', base), 'DEVICE_SESSION_EXPIRED');
  assert.equal(await deviceGate(db, headersFor(base), 'user-2', base), 'DEVICE_SESSION_EXPIRED');
});

test('WebAuthn 확인: 임시 키를 담은 challenge와 사이트·출처가 맞아야 함', async () => {
  const device = newKey();
  const origin = 'https://vault.test';
  const challenge = challengeFor('aleph-device-bind', session.spki, '1765400000000');
  const clientData = (o = origin, c = challenge) => Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: c, origin: o }));
  const authData = Buffer.concat([sha('vault.test'), Buffer.from([0x01, 0, 0, 0, 5])]);
  const assertion = (cd) => ({
    publicKey: device.spki, clientDataJSON: cd.toString('base64url'), authenticatorData: authData.toString('base64url'),
    signature: sign('sha256', Buffer.concat([authData, sha(cd)]), device.privateKey).toString('base64url'),
    challenge, origin, rpId: 'vault.test',
  });
  assert.deepEqual(await verifyAssertion(assertion(clientData())), { signCount: 5 });
  assert.equal(await verifyAssertion(assertion(clientData('https://evil.test'))), null);
  assert.equal(await verifyAssertion(assertion(clientData(origin, challengeFor('aleph-device-bind', newKey().spki, '1765400000000')))), null);
  assert.match(deviceIdOf(device.spki), /^[0-9a-f]{16}$/u);
});

test('서명 형식 검사', async () => {
  assert.equal(await verifyRequestSignature({ ...base, time: String(Date.now()), signature: 'x', sessionKey: session.spki }), 'DEVICE_SIGNATURE_INVALID');
});
