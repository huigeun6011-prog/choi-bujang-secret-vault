// Patterns copied from patterns.json (decide.mjs must not import or read files).
const EXPLOITATION = 'T1068';
const VALID_ACCOUNTS = 'T1078';
const MIN_ALERT_LEVEL = 5;
const MIN_BLOCK_LEVEL = 10;
const ADMIN_GROUPS = new Set(['administrators', 'admins', 'domain admins']);
const PATTERNS = {
  adminGroupAdded: { name: 'admin_group_added' },
  adminCommand: { name: 'unfamiliar_admin_command', description: /관리자\s*(?:명령|권한)/u },
  offHours: { name: 'off_hours_privilege_use', description: /(?:수업|업무)\s*시간\s*밖|업무처럼\s*보이지\s*않는\s*시각/u },
};

const text = (value) => (typeof value === 'string' ? value : '');

export function decide(alert) {
  const { rule, data } = alert ?? {};
  const techniques = Array.isArray(rule?.mitre) ? rule.mitre : [];
  if ((!techniques.includes(EXPLOITATION) && !techniques.includes(VALID_ACCOUNTS))
      || !Number.isInteger(rule.level) || rule.level < MIN_ALERT_LEVEL || rule.level > 16) {
    return { action: 'record', confidence: 0.1, reason: 'no_privilege_signal' };
  }

  const description = text(rule.description);
  const adminGroup = ADMIN_GROUPS.has(text(data?.group).toLowerCase());
  const adminUse = techniques.includes(EXPLOITATION) && PATTERNS.adminCommand.description.test(description);
  const pattern = adminGroup ? PATTERNS.adminGroupAdded
    : adminUse ? PATTERNS.adminCommand
      : PATTERNS.offHours.description.test(description) ? PATTERNS.offHours
        : null;
  const hasAccount = text(data?.srcuser).trim() !== '';
  if ((adminGroup || adminUse) && hasAccount && rule.level >= MIN_BLOCK_LEVEL) {
    return { action: 'block', confidence: rule.level >= 12 ? 0.97 : 0.9, reason: pattern.name };
  }
  return { action: 'alert', confidence: pattern ? 0.75 : 0.55, reason: pattern?.name ?? 'unconfirmed_privilege_change' };
}
