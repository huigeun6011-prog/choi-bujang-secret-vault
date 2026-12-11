import { respondWith, ruleIsActive } from '../lib.mjs';
import { decide } from './decide.mjs';

const ISOLATE_DURATION_MS = 60 * 60 * 1000;
const DEVICE_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/i;

// Deny rule for the ZTNA decider: isolate the infected PC until someone checks it.
export function respond(alert, options = {}) {
  const device = typeof alert?.agent?.name === 'string' && DEVICE_NAME.test(alert.agent.name) ? alert.agent.name : null;
  return respondWith(alert, decide(alert), {
    ...options, target: device && { device }, durationMs: ISOLATE_DURATION_MS,
  });
}

export function matchesDenyRule(rule, deviceName, now = Date.now()) {
  return ruleIsActive(rule, now) && typeof deviceName === 'string' && deviceName === rule.device;
}
