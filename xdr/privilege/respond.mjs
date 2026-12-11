import { accountOf, respondWith, ruleIsActive } from '../lib.mjs';
import { decide } from './decide.mjs';

const REVOKE_DURATION_MS = 30 * 60 * 1000;

// Deny rule for the ZTNA decider: revoke the hijacked account's sessions, not its source network.
export function respond(alert, options = {}) {
  const account = accountOf(alert?.data?.srcuser);
  return respondWith(alert, decide(alert), {
    ...options, target: account && { account, revokeSessions: true }, durationMs: REVOKE_DURATION_MS,
  });
}

export function matchesDenyRule(rule, verifiedAccount, now = Date.now()) {
  return ruleIsActive(rule, now) && typeof verifiedAccount === 'string' && verifiedAccount === rule.account;
}
