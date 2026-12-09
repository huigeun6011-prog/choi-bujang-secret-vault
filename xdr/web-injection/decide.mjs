const PUBLIC_APP_EXPLOITATION = 'T1190';
const MIN_BLOCK_LEVEL = 10;
const MIN_REPETITIONS = 8;
const PATTERNS = [
  { name: 'sql_injection', description: /SQL\s*(?:구문|표식)|데이터베이스\s*조회/u },
  { name: 'script_injection', description: /스크립트\s*(?:삽입|표식)/u },
  { name: 'path_traversal', description: /경로(?:를\s+여러\s+단계|\s+이탈)/u },
  { name: 'command_injection', description: /명령\s+구분자/u },
];

export function decide(alert) {
  const { rule, data } = alert ?? {};
  const techniques = Array.isArray(rule?.mitre) ? rule.mitre : rule?.mitre?.id;
  if (!Array.isArray(techniques) || !techniques.includes(PUBLIC_APP_EXPLOITATION)
      || !Number.isInteger(rule.level) || rule.level < 5 || rule.level > 16) {
    return { action: 'record', confidence: 0.1, reason: 'no_web_injection_signal' };
  }

  // Use the Wazuh rule description and its aggregate count, never a request URL as log text.
  const pattern = typeof rule.description === 'string'
    ? PATTERNS.find(({ description }) => description.test(rule.description))
    : undefined;
  const count = typeof data?.count === 'string' && /^\d+$/.test(data.count)
    ? Number(data.count)
    : data?.count;
  const hasSource = typeof data?.srcip === 'string' && data.srcip.trim() !== '';
  if (pattern && hasSource && rule.level >= MIN_BLOCK_LEVEL && Number.isSafeInteger(count)
      && count >= MIN_REPETITIONS) {
    return { action: 'block', confidence: rule.level >= 12 ? 0.97 : 0.9, reason: pattern.name };
  }
  return { action: 'alert', confidence: pattern ? 0.75 : 0.55, reason: pattern?.name ?? 'unconfirmed_web_injection' };
}
