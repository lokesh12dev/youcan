export interface MoneyValue {
  amountPaise: number;
  amountDecimal: string;
  currency?: string;
}

/**
 * Formats authoritative integer minor-unit amounts without floating-point arithmetic.
 */
export function formatMinorUnits(
  value: MoneyValue | null | undefined,
  fallbackLabel = 'Not configured',
): string {
  if (!value) return fallbackLabel;
  const symbol = value.currency === 'USD' ? '$' : value.currency === 'EUR' ? '€' : '₹';
  return `${symbol}${value.amountDecimal}`;
}
