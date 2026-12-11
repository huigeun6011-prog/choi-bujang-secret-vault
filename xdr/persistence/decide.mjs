// Patterns copied from patterns.json (decide.mjs must not import or read files).
const SERVICE = 'T1543';
const SCHEDULED_TASK = 'T1053';
const MIN_ALERT_LEVEL = 5;
const MIN_BLOCK_LEVEL = 10;
const TEMP_PATH = /\\AppData\\Local\\Temp\\[^\\]+\.(?:exe|dll|ps1|bat|cmd|vbs)$/i;
const STARTUP_PATH = /\\Start Menu\\Programs\\Startup\\[^\\]+$/i;
const PATTERNS = {
  unsignedService: { name: 'unsigned_new_service', description: /서명\s*(?:없|이\s*없)/u },
  scheduledTask: { name: 'unfamiliar_scheduled_task', description: /처음\s*보는|임의\s*문자열/u },
  startupChange: { name: 'startup_folder_change', description: /시작\s*(?:폴더|프로그램)/u },
};

const text = (value) => (typeof value === 'string' ? value : '');

export function decide(alert) {
  const { rule, data } = alert ?? {};
  const techniques = Array.isArray(rule?.mitre) ? rule.mitre : [];
  const isService = techniques.includes(SERVICE);
  const isTask = techniques.includes(SCHEDULED_TASK);
  if ((!isService && !isTask) || !Number.isInteger(rule.level) || rule.level < MIN_ALERT_LEVEL || rule.level > 16) {
    return { action: 'record', confidence: 0.1, reason: 'no_persistence_signal' };
  }

  const description = text(rule.description);
  const path = text(data?.path);
  const count = Number(text(data?.count) || data?.count);
  const pattern = STARTUP_PATH.test(path) || (isService && PATTERNS.startupChange.description.test(description) && !isTask)
    ? PATTERNS.startupChange
    : isTask && (TEMP_PATH.test(path) || PATTERNS.scheduledTask.description.test(description))
      ? PATTERNS.scheduledTask
      : isService && (TEMP_PATH.test(path) || PATTERNS.unsignedService.description.test(description))
        ? PATTERNS.unsignedService
        : null;
  // Clear: a high-level alert whose program sits in Temp/Startup, or repeated unsigned registrations.
  const strong = TEMP_PATH.test(path) || STARTUP_PATH.test(path)
    || (PATTERNS.unsignedService.description.test(description) && Number.isSafeInteger(count) && count >= 2);
  if (pattern && strong && rule.level >= MIN_BLOCK_LEVEL) {
    return { action: 'block', confidence: rule.level >= 12 ? 0.97 : 0.9, reason: pattern.name };
  }
  return { action: 'alert', confidence: pattern ? 0.75 : 0.55, reason: pattern?.name ?? 'unconfirmed_persistence' };
}
