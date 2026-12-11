import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { getSessionCookies, isAppOrigin } from './session-cookies.mjs';
import {
  DEVICE_SESSION_MS, appIdentity, bindIsFresh, challengeFor, checkAuthenticatorData, checkClientData,
  deviceIdOf, p256Key, verifyAssertion,
} from './device.mjs';

const config = JSON.parse(readFileSync(new URL('../aleph.config.json', import.meta.url), 'utf8'));
const { origin, rpId } = appIdentity(config.publicAppUrl);
const credentialPattern = /^[A-Za-z0-9_-]{16,1400}$/u;
const stateOf = (device) => device.revoked_at ? 'revoked' : device.approved_at ? 'approved' : 'pending';

// 11단계 기기 승인 흐름입니다. vercel.json이 /api/device를 api/notes.js로 넘기고, 그 함수가 서버 연결을 건네줍니다.
// GET: 내 기기 목록과 상태. POST register: 이 기기의 WebAuthn 공개키를 승인 대기로 등록.
// POST bind: 승인된 기기임을 WebAuthn으로 증명하고, 메모리에만 있는 임시 서명 키를 30분 동안 묶음.
// 승인 자체는 이 API에 없습니다. 관리자가 서버(DB)에서 approved_at을 채워야 하며, 화면의 버튼으로는 승인되지 않습니다.
export async function deviceHandler(request, response, getServices) {
  response.setHeader('Cache-Control', 'no-store');
  const { access } = getSessionCookies(request);
  if (!access) return response.status(401).json({ error: 'AUTH_REQUIRED' });
  if (request.method !== 'GET' && !isAppOrigin(request, config.publicAppUrl)) {
    return response.status(403).json({ error: 'ORIGIN_DENIED' });
  }
  if (!['GET', 'POST'].includes(request.method)) {
    response.setHeader('Allow', 'GET, POST');
    return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }
  try {
    const { db, verify } = getServices();
    const principal = await verify(`Bearer ${access}`);
    if (!principal) return response.status(401).json({ error: 'INVALID_AUTH' });
    const devices = db.from('devices');

    if (request.method === 'GET') {
      const { data, error } = await devices.select('device_id,credential_id,created_at,approved_at,revoked_at')
        .eq('owner_id', principal.userId).order('created_at');
      if (error) return response.status(503).json({ error: 'DEVICES_UNAVAILABLE' });
      return response.status(200).json({
        devices: data.map(d => ({ deviceId: d.device_id, state: stateOf(d), createdAt: d.created_at })),
        credentialIds: data.filter(d => !d.revoked_at).map(d => d.credential_id),
      });
    }

    const body = request.body ?? {};
    if (body.action === 'register') {
      const { time, credentialId, publicKey, publicKeyAlgorithm, clientDataJSON, authenticatorData } = body;
      if (!bindIsFresh(time) || publicKeyAlgorithm !== -7 || !(await p256Key(publicKey))
          || typeof credentialId !== 'string' || !credentialPattern.test(credentialId)
          || typeof clientDataJSON !== 'string'
          || !checkClientData(clientDataJSON, { type: 'webauthn.create', challenge: challengeFor('aleph-device-register', time), origin })) {
        return response.status(400).json({ error: 'INVALID_REGISTRATION' });
      }
      const auth = checkAuthenticatorData(authenticatorData, rpId);
      if (!auth) return response.status(400).json({ error: 'INVALID_REGISTRATION' });
      const deviceId = deviceIdOf(publicKey);
      const { error } = await devices.insert({
        device_id: deviceId, owner_id: principal.userId, credential_id: credentialId,
        public_key: publicKey, sign_count: auth.signCount,
      });
      if (error?.code === '23505') return response.status(409).json({ error: 'DEVICE_EXISTS' });
      if (error) return response.status(503).json({ error: 'DEVICES_UNAVAILABLE' });
      return response.status(201).json({ deviceId, state: 'pending' });
    }

    if (body.action === 'bind') {
      const { time, credentialId, sessionKey, clientDataJSON, authenticatorData, signature } = body;
      if (!bindIsFresh(time) || !(await p256Key(sessionKey)) || typeof credentialId !== 'string'
          || !credentialPattern.test(credentialId)) {
        return response.status(400).json({ error: 'INVALID_BIND' });
      }
      const { data: device, error } = await devices
        .select('device_id,public_key,sign_count,approved_at,revoked_at')
        .eq('credential_id', credentialId).eq('owner_id', principal.userId).maybeSingle();
      if (error) return response.status(503).json({ error: 'DEVICES_UNAVAILABLE' });
      if (!device) return response.status(404).json({ error: 'DEVICE_UNKNOWN' });
      const auth = await verifyAssertion({
        publicKey: device.public_key, clientDataJSON, authenticatorData, signature, origin, rpId,
        challenge: challengeFor('aleph-device-bind', sessionKey, time),
      });
      if (!auth) return response.status(403).json({ error: 'DEVICE_ASSERTION_INVALID' });
      // 서명 횟수가 줄거나 그대로면 같은 키가 복제됐을 수 있습니다. 횟수를 세지 않는 인증기(0)는 예외입니다.
      if ((auth.signCount || device.sign_count) && auth.signCount <= device.sign_count) {
        return response.status(403).json({ error: 'DEVICE_COUNTER_INVALID' });
      }
      if (device.revoked_at) return response.status(403).json({ error: 'DEVICE_REVOKED', deviceId: device.device_id });
      if (!device.approved_at) return response.status(403).json({ error: 'DEVICE_PENDING', deviceId: device.device_id });
      const { error: countError } = await devices.update({ sign_count: auth.signCount })
        .eq('device_id', device.device_id).eq('owner_id', principal.userId);
      if (countError) return response.status(503).json({ error: 'DEVICES_UNAVAILABLE' });
      const session = randomUUID();
      const expiresAt = new Date(Date.now() + DEVICE_SESSION_MS).toISOString();
      // shortcut: 만료된 기기 세션 행을 지우지 않습니다. 사용자가 늘면 주기적인 정리 작업이 필요합니다.
      const { error: sessionError } = await db.from('device_sessions').insert({
        session_id: session, device_id: device.device_id, owner_id: principal.userId,
        session_key: sessionKey, expires_at: expiresAt,
      });
      if (sessionError) return response.status(503).json({ error: 'DEVICES_UNAVAILABLE' });
      return response.status(200).json({ session, deviceId: device.device_id, expiresAt });
    }

    return response.status(400).json({ error: 'INVALID_ACTION' });
  } catch {
    return response.status(503).json({ error: 'DEVICES_UNAVAILABLE' });
  }
}
