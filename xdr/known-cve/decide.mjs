// Patterns copied from patterns.json (decide.mjs must not import or read files).
const PUBLIC_APP_EXPLOITATION = 'T1190';
const MIN_ALERT_LEVEL = 5;
const MIN_BLOCK_LEVEL = 10;
const PATTERNS = {
  jndiRemoteLookup: { name: 'jndi_remote_lookup', request: /\$\{jndi:(?:ldaps?|rmi|dns|iiop|nis|nds|corba|https?):\/\/[^}\s]+\}/i },
  cveReference: { name: 'cve_2021_44228_reference', description: /CVE-2021-44228|원격\s*조회\s*구문/u },
  scannerTrace: { name: 'vulnerability_scanner_trace', description: /점검\s*(?:흔적|도구)/u },
};

const text = (value) => (typeof value === 'string' ? value : '');

export function decide(alert) {
  const { rule, data } = alert ?? {};
  const techniques = Array.isArray(rule?.mitre) ? rule.mitre : [];
  if (!techniques.includes(PUBLIC_APP_EXPLOITATION) || !Number.isInteger(rule.level)
      || rule.level < MIN_ALERT_LEVEL || rule.level > 16) {
    return { action: 'record', confidence: 0.1, reason: 'no_known_cve_signal' };
  }

  const description = text(rule.description);
  const lookup = [data?.url, data?.useragent].some((value) => PATTERNS.jndiRemoteLookup.request.test(text(value)));
  const hasSource = text(data?.srcip).trim() !== '';
  if (lookup && hasSource && rule.level >= MIN_BLOCK_LEVEL) {
    return { action: 'block', confidence: rule.level >= 12 ? 0.97 : 0.9, reason: PATTERNS.jndiRemoteLookup.name };
  }
  // A CVE name or a partial lookup without the full syntax is only a lead.
  const weak = [PATTERNS.scannerTrace, PATTERNS.cveReference].find((p) => p.description.test(description));
  if (lookup || weak) {
    return { action: 'alert', confidence: 0.75, reason: lookup ? PATTERNS.jndiRemoteLookup.name : weak.name };
  }
  return { action: 'alert', confidence: 0.55, reason: 'unconfirmed_known_cve' };
}
