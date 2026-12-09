const BRUTE_FORCE_TECHNIQUE = /^T1110(?:\.\d{3})?$/;
const PATTERNS = {
  repeatedFailures: { name: 'repeated_login_failures', minFailures: 15 },
  passwordSpray: { name: 'password_spraying', minAccounts: 8 },
};
const MIN_ALERT_LEVEL = 5;
const MIN_BLOCK_LEVEL = 10;
const MIN_ALERT_FAILURES = 3;

export function decide(alert) {
  const { data, rule } = alert ?? {};
  const techniques = Array.isArray(rule?.mitre) ? rule.mitre : rule?.mitre?.id;
  const isBruteForce = Array.isArray(techniques) && techniques.some(
    (id) => typeof id === 'string' && BRUTE_FORCE_TECHNIQUE.test(id),
  );
  if (!isBruteForce || !Number.isInteger(rule.level) || rule.level < MIN_ALERT_LEVEL) {
    return { action: 'record', confidence: 0.1, reason: 'no_brute_force_pattern' };
  }

  const count = typeof data?.count === 'string' && /^\d+$/.test(data.count)
    ? Number(data.count)
    : data?.count;
  const failures = Number.isSafeInteger(count) && count > 0 ? count : 0;
  const accountList = typeof data?.accounts === 'string' ? data.accounts.split(',') : data?.accounts;
  const accounts = new Set();
  if (Array.isArray(accountList)) {
    for (const value of accountList) {
      if (typeof value === 'string' && value.trim()) accounts.add(value.trim().toLowerCase());
    }
  }
  const hasSource = typeof data?.srcip === 'string' && data.srcip.trim() !== '';
  const hasAccount = typeof data?.srcuser === 'string' && data.srcuser.trim() !== '';
  const isSpray = accounts.size >= PATTERNS.passwordSpray.minAccounts;
  const isBurst = hasAccount && failures >= PATTERNS.repeatedFailures.minFailures;

  if (hasSource && rule.level >= MIN_BLOCK_LEVEL && (isSpray || isBurst)) {
    const pattern = isSpray ? PATTERNS.passwordSpray : PATTERNS.repeatedFailures;
    return { action: 'block', confidence: rule.level >= 12 ? 0.97 : 0.9, reason: pattern.name };
  }
  if (failures >= MIN_ALERT_FAILURES || accounts.size >= 2) {
    const pattern = accounts.size >= 2 ? PATTERNS.passwordSpray : PATTERNS.repeatedFailures;
    return { action: 'alert', confidence: rule.level >= MIN_BLOCK_LEVEL ? 0.8 : 0.65, reason: pattern.name };
  }
  return { action: 'record', confidence: 0.3, reason: 'insufficient_brute_force_evidence' };
}
