import { MoneyHelper } from './money.helper';

describe('MoneyHelper precision, rounding & JSON serialization', () => {
  it('serializes BigInt paise safely and rejects overflow beyond MAX_SAFE_INTEGER', () => {
    expect(MoneyHelper.toSafePaiseNumber(600000n)).toBe(600000);
    expect(MoneyHelper.paiseToDecimalString(600000n)).toBe('6000.00');
    expect(MoneyHelper.paiseToDecimalString(-105n)).toBe('-1.05');
    expect(() =>
      MoneyHelper.toSafePaiseNumber(BigInt(Number.MAX_SAFE_INTEGER) + 1n),
    ).toThrow(RangeError);
  });

  it('parses decimal currency strings strictly without float drift', () => {
    expect(MoneyHelper.decimalStringToPaise('6000.00')).toBe(600000n);
    expect(MoneyHelper.decimalStringToPaise('5084.75')).toBe(508475n);
    expect(MoneyHelper.decimalStringToPaise('0.10')).toBe(10n);
    expect(() => MoneyHelper.decimalStringToPaise('10.123')).toThrow();
    expect(() => MoneyHelper.decimalStringToPaise('abc')).toThrow();
  });

  it('calculates no-tax, tax-exclusive, and tax-inclusive lines accurately to exact paise', () => {
    // 1. No-tax
    const noTax = MoneyHelper.calculateLineTotals({
      quantityMilliUnits: 1000,
      unitPricePaise: 600000n,
      taxMode: 'NONE',
      taxRateBps: 0,
    });
    expect(noTax.totalPaise).toBe(600000n);
    expect(noTax.taxPaise).toBe(0n);

    // 2. Tax-exclusive (6000 + 18% GST = 7080)
    const excl = MoneyHelper.calculateLineTotals({
      quantityMilliUnits: 1000,
      unitPricePaise: 600000n,
      taxMode: 'EXCLUSIVE',
      taxRateBps: 1800,
    });
    expect(excl.taxableBasePaise).toBe(600000n);
    expect(excl.cgstPaise).toBe(54000n);
    expect(excl.sgstPaise).toBe(54000n);
    expect(excl.totalPaise).toBe(708000n);

    // 3. Tax-inclusive (6000 total incl. 18% GST => 5084.75 base + 915.25 tax)
    const incl = MoneyHelper.calculateLineTotals({
      quantityMilliUnits: 1000,
      unitPricePaise: 600000n,
      taxMode: 'INCLUSIVE',
      taxRateBps: 1800,
    });
    expect(incl.taxableBasePaise).toBe(508475n);
    expect(incl.taxPaise).toBe(91525n);
    expect(incl.taxableBasePaise + incl.taxPaise).toBe(600000n);
  });

  it('serializes lossless minor-unit strings well beyond MAX_SAFE_INTEGER', () => {
    const beyondSafe = BigInt(Number.MAX_SAFE_INTEGER) + 2n; // 9007199254740993n
    const dto = MoneyHelper.toLosslessMoneyDto(beyondSafe, 'INR', 2);
    expect(dto).toEqual({
      amountPaiseStr: '9007199254740993',
      amountDecimal: '90071992547409.93',
      currency: 'INR',
      currencyExponent: 2,
    });
    expect(MoneyHelper.parseMinorUnitsInput('9007199254740993')).toBe(beyondSafe);
    expect(() => MoneyHelper.parseMinorUnitsInput(9007199254740993)).toThrow(
      RangeError,
    );
    expect(MoneyHelper.calculateRatioPctString(200000n, 0n)).toBeNull();
    expect(MoneyHelper.calculateRatioPctString(150000n, 600000n)).toBe('25.00');
  });

  it('allocates uneven deferred amounts across months with zero paisa loss', () => {
    const slices = MoneyHelper.allocateEvenlyPaise(500000n, 3);
    expect(slices).toEqual([166667n, 166667n, 166666n]);
    expect(slices.reduce((a, b) => a + b, 0n)).toBe(500000n);
  });
});
