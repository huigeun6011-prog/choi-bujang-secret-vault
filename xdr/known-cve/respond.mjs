import { canonicalAddress, respondWith, ruleIsActive } from '../lib.mjs';
import { decide } from './decide.mjs';

const BLOCK_DURATION_MS = 15 * 60 * 1000;

// Deny rule for the ZTNA decider: the attacking source address, never a user account.
export function respond(alert, options = {}) {
  const sourceIp = canonicalAddress(alert?.data?.srcip);
  return respondWith(alert, decide(alert), {
    ...options, target: sourceIp && { sourceIp }, durationMs: BLOCK_DURATION_MS,
  });
}

export function matchesDenyRule(rule, verifiedSourceIp, now = Date.now()) {
  return ruleIsActive(rule, now) && canonicalAddress(verifiedSourceIp) === rule.sourceIp;
}
