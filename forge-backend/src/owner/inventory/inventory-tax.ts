import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { MoneyHelper } from '../../common/money/money.helper';
import { InternalAccountingLineInput } from '../accounting/accounting-posting.service';

export async function inventoryTax(
  tx: Prisma.TransactionClient,
  legalEntityId: string,
  direction: 'INPUT' | 'OUTPUT',
  rows: Array<{ taxCodeId?: string | null; netMinor: bigint }>,
) {
  const taxIds = [...new Set(rows.flatMap(({ taxCodeId }) => taxCodeId ? [taxCodeId] : []))];
  if (!taxIds.length) return { amounts: rows.map(() => 0n), journalLines: [], totalTax: 0n };

  const taxes = await tx.taxCode.findMany({ where: { legalEntityId, id: { in: taxIds }, isActive: true } });
  if (taxes.length !== taxIds.length || taxes.some((tax) => !['EXCLUSIVE', 'NONE'].includes(tax.taxMode))) {
    throw new BadRequestException('Select an active tax-exclusive or exempt tax code in this legal entity.');
  }
  const byId = new Map(taxes.map((tax) => [tax.id, tax]));
  const journalLines: InternalAccountingLineInput[] = [];
  const accountIds = [...new Set(taxes.flatMap((tax) =>
    [tax.inputCgstAccountId, tax.inputSgstAccountId, tax.inputIgstAccountId,
      tax.outputCgstAccountId, tax.outputSgstAccountId, tax.outputIgstAccountId].filter((id): id is string => !!id)))];
  const accounts = await tx.account.findMany({
    where: { id: { in: accountIds }, legalEntityId, isActive: true, subType: `TAX_${direction}` },
    select: { id: true, code: true },
  });
  const mapped = new Map(accounts.map((account) => [account.id, account.code]));
  const amounts = rows.map(({ taxCodeId, netMinor }) => {
    const code = taxCodeId ? byId.get(taxCodeId)! : undefined;
    if (!code || code.taxMode === 'NONE' || code.rateBps === 0) return 0n;
    const { rateBps, cgstRateBps, sgstRateBps, igstRateBps, isIntraStateSplit } = code;
    if (rateBps < 0 || rateBps > 10000 || (isIntraStateSplit
      ? igstRateBps !== 0 || cgstRateBps < 0 || sgstRateBps < 0 || cgstRateBps + sgstRateBps !== rateBps
      : igstRateBps !== rateBps || cgstRateBps !== 0 || sgstRateBps !== 0)) {
      throw new BadRequestException('The tax code has inconsistent rates.');
    }
    const tax = MoneyHelper.roundHalfUpDivision(netMinor * BigInt(rateBps), 10000n);
    const central = isIntraStateSplit ? MoneyHelper.roundHalfUpDivision(tax * BigInt(cgstRateBps), BigInt(rateBps)) : 0n;
    const components = isIntraStateSplit
      ? [
          { id: direction === 'INPUT' ? code.inputCgstAccountId : code.outputCgstAccountId, value: central },
          { id: direction === 'INPUT' ? code.inputSgstAccountId : code.outputSgstAccountId, value: tax - central },
        ]
      : [{ id: direction === 'INPUT' ? code.inputIgstAccountId : code.outputIgstAccountId, value: tax }];
    for (const { id, value } of components) {
      if (value === 0n) continue;
      const accountCode = id ? mapped.get(id) : undefined;
      if (!accountCode) throw new BadRequestException('Configure the tax account for the selected tax code.');
      journalLines.push({
        accountCode, taxCodeId: code.id, taxableBasePaise: netMinor, taxPaise: value,
        ...(direction === 'INPUT' ? { debitPaise: value } : { creditPaise: value }),
      });
    }
    return tax;
  });
  return { amounts, journalLines, totalTax: amounts.reduce((sum, value) => sum + value, 0n) };
}
