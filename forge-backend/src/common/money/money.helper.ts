export type SupportedTaxMode = 'NONE' | 'EXCLUSIVE' | 'INCLUSIVE';

export interface MoneyDto {
  amountPaise: number;
  amountDecimal: string;
  currency: string;
}

export interface LineTaxCalculationInput {
  quantityMilliUnits: number; // e.g. 1000 = 1.000 unit
  unitPricePaise: bigint;
  discountPaise?: bigint;
  taxMode: SupportedTaxMode;
  taxRateBps: number; // e.g. 1800 = 18.00%
}

export interface LineTaxCalculationResult {
  grossPaise: bigint;
  discountPaise: bigint;
  taxableBasePaise: bigint;
  taxPaise: bigint;
  cgstPaise: bigint;
  sgstPaise: bigint;
  totalPaise: bigint;
}

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

/**
 * Exact monetary conversion & half-up rounding utilities using integer minor units (paise).
 * Zero floating-point arithmetic occurs on currency values.
 */
export class MoneyHelper {
  static toSafePaiseNumber(value: bigint): number {
    if (value > MAX_SAFE_BIGINT || value < MIN_SAFE_BIGINT) {
      throw new RangeError(
        `Monetary value ${value.toString()} exceeds JavaScript safe integer serialization range.`,
      );
    }
    return Number(value);
  }

  static paiseToDecimalString(paise: bigint | number, decimals = 2): string {
    const val = typeof paise === 'bigint' ? paise : BigInt(Math.trunc(paise));
    const negative = val < 0n;
    const abs = negative ? -val : val;
    const factor = 10n ** BigInt(decimals);
    const whole = abs / factor;
    const frac = (abs % factor).toString().padStart(decimals, '0');
    return `${negative ? '-' : ''}${whole.toString()}.${frac}`;
  }

  static decimalStringToPaise(input: string, decimals = 2): bigint {
    const trimmed = input.trim();
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(trimmed);
    if (!match) {
      throw new Error(`Invalid decimal monetary format: "${input}"`);
    }
    const sign = match[1] === '-' ? -1n : 1n;
    const whole = match[2];
    const fracRaw = match[3] ?? '';
    if (fracRaw.length > decimals) {
      throw new Error(
        `Too many decimal places (${fracRaw.length}) for currency precision ${decimals}: "${input}"`,
      );
    }
    const frac = fracRaw.padEnd(decimals, '0');
    return sign * BigInt(`${whole}${frac}`);
  }

  static toMoneyDto(paise: bigint, currency = 'INR', decimals = 2): MoneyDto {
    return {
      amountPaise: MoneyHelper.toSafePaiseNumber(paise),
      amountDecimal: MoneyHelper.paiseToDecimalString(paise, decimals),
      currency,
    };
  }

  /**
   * Deterministic half-up integer division for positive or negative BigInts.
   */
  static roundHalfUpDivision(numerator: bigint, denominator: bigint): bigint {
    if (denominator === 0n) {
      throw new Error('Division by zero in MoneyHelper.roundHalfUpDivision.');
    }
    const sign = (numerator < 0n) !== (denominator < 0n) ? -1n : 1n;
    const absNum = numerator < 0n ? -numerator : numerator;
    const absDen = denominator < 0n ? -denominator : denominator;
    const quotient = absNum / absDen;
    const remainder = absNum % absDen;
    const rounded = remainder * 2n >= absDen ? quotient + 1n : quotient;
    return sign * rounded;
  }

  /**
   * Splits an amount cleanly across `parts` slices without losing a single paisa.
   */
  static allocateEvenlyPaise(totalPaise: bigint, parts: number): bigint[] {
    if (!Number.isInteger(parts) || parts <= 0) {
      throw new Error(`Invalid allocation part count: ${parts}`);
    }
    const count = BigInt(parts);
    const base = totalPaise / count;
    const remainder = totalPaise % count;
    const result: bigint[] = [];
    const absRem = remainder < 0n ? -remainder : remainder;
    const step = remainder < 0n ? -1n : 1n;
    for (let i = 0; i < parts; i++) {
      result.push(BigInt(i) < absRem ? base + step : base);
    }
    return result;
  }

  /**
   * Computes configurable tax-exclusive, tax-inclusive, or no-tax line totals in exact minor units.
   */
  static calculateLineTotals(input: LineTaxCalculationInput): LineTaxCalculationResult {
    const qtyMilli = BigInt(Math.trunc(input.quantityMilliUnits));
    if (qtyMilli < 0n || input.unitPricePaise < 0n) {
      throw new Error('Quantity and unit price must be non-negative.');
    }
    const grossPaise = MoneyHelper.roundHalfUpDivision(
      qtyMilli * input.unitPricePaise,
      1000n,
    );
    const discountPaise = input.discountPaise ?? 0n;
    if (discountPaise < 0n || discountPaise > grossPaise) {
      throw new Error('Discount must be between 0 and gross line amount.');
    }
    const netAmount = grossPaise - discountPaise;

    if (input.taxMode === 'NONE' || input.taxRateBps <= 0) {
      return {
        grossPaise,
        discountPaise,
        taxableBasePaise: netAmount,
        taxPaise: 0n,
        cgstPaise: 0n,
        sgstPaise: 0n,
        totalPaise: netAmount,
      };
    }

    const rateBps = BigInt(input.taxRateBps);
    if (input.taxMode === 'EXCLUSIVE') {
      const taxPaise = MoneyHelper.roundHalfUpDivision(netAmount * rateBps, 10000n);
      const cgstPaise = MoneyHelper.roundHalfUpDivision(taxPaise, 2n);
      const sgstPaise = taxPaise - cgstPaise;
      return {
        grossPaise,
        discountPaise,
        taxableBasePaise: netAmount,
        taxPaise,
        cgstPaise,
        sgstPaise,
        totalPaise: netAmount + taxPaise,
      };
    }

    // TAX_INCLUSIVE: extract base cleanly so taxableBase + tax === netAmount
    const taxableBasePaise = MoneyHelper.roundHalfUpDivision(
      netAmount * 10000n,
      10000n + rateBps,
    );
    const taxPaise = netAmount - taxableBasePaise;
    const cgstPaise = MoneyHelper.roundHalfUpDivision(taxPaise, 2n);
    const sgstPaise = taxPaise - cgstPaise;
    return {
      grossPaise,
      discountPaise,
      taxableBasePaise,
      taxPaise,
      cgstPaise,
      sgstPaise,
      totalPaise: netAmount,
    };
  }
}
