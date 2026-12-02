const SENSITIVE_KEY_PATTERNS = [
  /password/i,
  /secret/i,
  /token/i,
  /api[-_]?key/i,
  /authorization/i,
  /pan$/i,
  /gstin$/i,
  /bankaccount/i,
  /accountnumber/i,
];

export function redactSensitiveData<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item)) as unknown as T;
  }
  if (typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [key, rawVal] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERNS.some((rx) => rx.test(key))) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactSensitiveData(rawVal);
      }
    }
    return out as T;
  }
  return value;
}
