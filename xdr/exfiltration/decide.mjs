// Patterns copied from patterns.json (decide.mjs must not import or read files).
const EXFIL_TECHNIQUES = ['T1041', 'T1048'];
const MIN_ALERT_LEVEL = 5;
const MIN_BLOCK_LEVEL = 10;
const LARGE_BYTES = 50_000_000;
const MIN_REPEATS = 5;
const REPEAT_BYTES = 10_000_000;
const PATTERNS = {
  largeTransfer: { name: 'large_transfer_new_destination' },
  offHoursArchive: { name: 'off_hours_archive_exfiltration', description: /(?:수업|업무)\s*시간\s*밖.*압축|압축.*(?:수업|업무)\s*시간\s*밖/u },
  commandChannel: { name: 'command_channel_transfer', description: /명령\s*통로/u },
};

const text = (value) => (typeof value === 'string' ? value : '');
const integer = (value) => (typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value);

export function decide(alert) {
  const { rule, data } = alert ?? {};
  const techniques = Array.isArray(rule?.mitre) ? rule.mitre : [];
  if (!EXFIL_TECHNIQUES.some((id) => techniques.includes(id)) || !Number.isInteger(rule.level)
      || rule.level < MIN_ALERT_LEVEL || rule.level > 16) {
    return { action: 'record', confidence: 0.1, reason: 'no_exfiltration_signal' };
  }

  const description = text(rule.description);
  const bytes = integer(data?.bytes);
  const count = integer(data?.count);
  const hasDestination = text(data?.dstip).trim() !== '';
  const large = Number.isSafeInteger(bytes) && bytes >= LARGE_BYTES;
  const repeated = Number.isSafeInteger(count) && count >= MIN_REPEATS
    && Number.isSafeInteger(bytes) && bytes >= REPEAT_BYTES;
  const pattern = PATTERNS.offHoursArchive.description.test(description) ? PATTERNS.offHoursArchive
    : techniques.includes('T1041') && PATTERNS.commandChannel.description.test(description) ? PATTERNS.commandChannel
      : large || repeated ? PATTERNS.largeTransfer
        : null;
  if (hasDestination && (large || repeated) && rule.level >= MIN_BLOCK_LEVEL) {
    return { action: 'block', confidence: rule.level >= 12 ? 0.97 : 0.9, reason: pattern.name };
  }
  return { action: 'alert', confidence: pattern ? 0.75 : 0.55, reason: pattern?.name ?? 'unconfirmed_exfiltration' };
}
