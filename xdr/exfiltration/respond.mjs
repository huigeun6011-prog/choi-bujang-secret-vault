import { canonicalAddress, respondWith, ruleIsActive } from '../lib.mjs';
import { decide } from './decide.mjs';

const BLOCK_DURATION_MS = 60 * 60 * 1000;

// Deny rule for the ZTNA decider: the outbound destination, so the user keeps working.
export function respond(alert, options = {}) {
  const destinationIp = canonicalAddress(alert?.data?.dstip);
  return respondWith(alert, decide(alert), {
    ...options, target: destinationIp && { destinationIp }, durationMs: BLOCK_DURATION_MS,
  });
}

export function matchesDenyRule(rule, destinationIp, now = Date.now()) {
  return ruleIsActive(rule, now) && canonicalAddress(destinationIp) === rule.destinationIp;
}
