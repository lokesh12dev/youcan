export interface LosslessMoneyValue {
  amountPaiseStr: string;
  amountDecimal: string;
  currency?: string;
  currencyExponent?: number;
}

export interface LegacyMoneyValue {
  amountPaise?: number;
  amountPaiseStr?: string;
  amountDecimal: string;
  currency?: string;
}

export type MoneyValue = LosslessMoneyValue | LegacyMoneyValue;

/**
 * Formats authoritative minor-unit strings without IEEE-754 float precision loss.
 * Safely supports numbers well past JavaScript MAX_SAFE_INTEGER via BigInt string math.
 */
export function formatMinorUnits(
  value: LosslessMoneyValue | LegacyMoneyValue | string | null | undefined,
  fallbackLabel = 'Not configured',
  currency = 'INR',
): string {
  if (value === null || value === undefined) return fallbackLabel;
  if (typeof value === 'string') {
    const num = Number(value);
    if (!Number.isNaN(num)) {
      const symbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '₹';
      return `${symbol}${formatDecimalWithCommas(value)}`;
    }
    return value;
  }
  const cur = value.currency ?? currency;
  const symbol = cur === 'USD' ? '$' : cur === 'EUR' ? '€' : '₹';
  return `${symbol}${formatDecimalWithCommas(value.amountDecimal)}`;
}

/**
 * Converts user decimal input ("6000.00" or "6000") strictly to minor-unit BigInt string ("600000")
 * without float arithmetic.
 */
export function decimalToPaiseStr(raw: string, exponent = 2): string {
  const cleaned = raw.replace(/[₹$€,\s]/g, '').trim();
  if (!cleaned) return '0';
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!match) {
    throw new Error(`Invalid monetary format "${raw}"`);
  }
  const sign = match[1] === '-' ? '-' : '';
  const whole = match[2];
  const fracRaw = match[3] ?? '';
  if (fracRaw.length > exponent) {
    throw new Error(`Maximum ${exponent} decimal places permitted.`);
  }
  const frac = fracRaw.padEnd(exponent, '0');
  const val = BigInt(`${sign}${whole}${frac}`);
  return val.toString();
}

export function paiseStrToDecimal(paiseStr: string, exponent = 2): string {
  const trimmed = paiseStr.trim();
  if (!/^-?\d+$/.test(trimmed)) return '0.00';
  const val = BigInt(trimmed);
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const factor = 10n ** BigInt(exponent);
  const whole = abs / factor;
  const frac = (abs % factor).toString().padStart(exponent, '0');
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

export function formatDecimalWithCommas(decimalStr: string): string {
  const trimmed = decimalStr.trim();
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(trimmed);
  if (!match) return decimalStr;
  const sign = match[1];
  const intPart = match[2];
  const decPart = match[3] ?? '';
  // Indian numbering system formatting (last 3 digits, then pairs of 2) cleanly on BigInt strings
  if (intPart.length <= 3) {
    return `${sign}${intPart}${decPart}`;
  }
  const lastThree = intPart.slice(-3);
  const leading = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${sign}${leading},${lastThree}${decPart}`;
}
