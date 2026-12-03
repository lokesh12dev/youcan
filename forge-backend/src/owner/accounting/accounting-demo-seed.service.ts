import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService } from './accounting-posting.service';
import { AccountingSetupService } from './accounting-setup.service';
import { formatDateIso } from './accounting.types';

/**
 * Seeds a clearly labeled sample accounting demonstration dataset (dev/test only).
 * Prohibited in production mode (`NODE_ENV === 'production'`).
 */
@Injectable()
export class AccountingDemoSeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly postingService: AccountingPostingService,
  ) {}

  async seedSampleGymDataset(
    organizationId: string,
    actorUserId: string,
    legalEntityId?: string,
  ) {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException(
        'Sample demo accounting seed is disabled in production environments.',
      );
    }

    const init = await this.setupService.initializeEntityAccounting(
      organizationId,
      actorUserId,
      legalEntityId,
    );
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      init.legalEntityId,
    );

    const branches = await this.prisma.branch.findMany({
      where: { legalEntityId: legalEntity.id },
      orderBy: { code: 'asc' },
    });
    const branch1 = branches[0]?.id ?? null;
    const branch2 = branches[1]?.id ?? branch1;

    // Pick dates cleanly inside current FiscalYear & open periods
    const fy = await this.prisma.fiscalYear.findFirstOrThrow({
      where: { legalEntityId: legalEntity.id },
      include: { periods: { orderBy: { periodNumber: 'asc' } } },
    });

    const today = new Date();
    const openCurrentIdx = fy.periods.findIndex(
      (p) => p.startDate <= today && p.endDate >= today,
    );
    const baseIdx = openCurrentIdx >= 2 ? openCurrentIdx - 2 : 0;
    const p1 = fy.periods[baseIdx];
    const p2 = fy.periods[Math.min(baseIdx + 1, fy.periods.length - 1)];
    const p3 = fy.periods[Math.min(baseIdx + 2, fy.periods.length - 1)];

    const d1 = formatDateIso(p1.startDate);
    const d1Mid = formatDateIso(new Date(p1.startDate.getTime() + 9 * 86400000));
    const d2 = formatDateIso(p2.startDate);
    const d3 = formatDateIso(p3.startDate);

    const events = [
      {
        idempotencyKey: 'demo-seed-v1-capital',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_CAPITAL',
        sourceEntityId: 'demo-cap-1',
        postingDate: d1,
        description: '[DEMO] Founding Owner Capital Injection',
        lines: [
          { accountCode: '1020', debitPaise: 150000000n, description: '[DEMO] Initial capital bank deposit' },
          { accountCode: '3010', creditPaise: 150000000n, description: '[DEMO] Owner Equity Capital' },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-equipment',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_EQUIPMENT',
        sourceEntityId: 'demo-eq-1',
        branchId: branch1,
        postingDate: d1,
        description: '[DEMO] Commercial Gym Equipment & GST Input Credit',
        lines: [
          { accountCode: '1510', debitPaise: 75000000n, description: '[DEMO] Racks, benches & treadmills' },
          { accountCode: '1320', debitPaise: 6750000n, description: '[DEMO] Input CGST 9%' },
          { accountCode: '1330', debitPaise: 6750000n, description: '[DEMO] Input SGST 9%' },
          { accountCode: '1020', creditPaise: 88500000n, description: '[DEMO] Bank payment to vendor' },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-sec-deposit',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_DEPOSIT',
        sourceEntityId: 'demo-dep-1',
        branchId: branch1,
        postingDate: d1,
        description: '[DEMO] Landlord Security Deposit Paid',
        lines: [
          { accountCode: '1400', debitPaise: 15000000n },
          { accountCode: '1020', creditPaise: 15000000n },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-mem-inv-6k',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_MEMBERSHIP',
        sourceEntityId: 'demo-inv-6k',
        branchId: branch1,
        postingDate: d1Mid,
        description: '[DEMO] 3-Month Prepaid Membership ₹6,000 + 18% GST (Invoice)',
        lines: [
          { accountCode: '1100', debitPaise: 708000n },
          { accountCode: '2110', creditPaise: 600000n },
          { accountCode: '2210', creditPaise: 54000n },
          { accountCode: '2220', creditPaise: 54000n },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-mem-pay-6k',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_PAYMENT',
        sourceEntityId: 'demo-pay-6k',
        branchId: branch1,
        postingDate: d1Mid,
        description: '[DEMO] UPI Receipt for ₹7,080 3-Month Membership',
        lines: [
          { accountCode: '1020', debitPaise: 708000n },
          { accountCode: '1100', creditPaise: 708000n },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-recog-m1',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_RECOG',
        sourceEntityId: 'demo-rec-m1',
        branchId: branch1,
        postingDate: d1Mid,
        description: '[DEMO] Month 1 Earned Membership Revenue (₹2,000)',
        lines: [
          { accountCode: '2110', debitPaise: 200000n },
          { accountCode: '4010', creditPaise: 200000n },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-pt-cash',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_PT',
        sourceEntityId: 'demo-pt-1',
        branchId: branch2,
        postingDate: d2,
        description: '[DEMO] Cash Personal Training Package & Day Passes',
        lines: [
          { accountCode: '1010', debitPaise: 4500000n },
          { accountCode: '4020', creditPaise: 3000000n },
          { accountCode: '4040', creditPaise: 1500000n },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-cash-deposit',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_CONTRA',
        sourceEntityId: 'demo-contra-1',
        branchId: branch2,
        postingDate: d2,
        description: '[DEMO] Cash Drawer Deposit into Operating Bank',
        lines: [
          { accountCode: '1020', debitPaise: 3000000n },
          { accountCode: '1010', creditPaise: 3000000n },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-recog-m2',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_RECOG',
        sourceEntityId: 'demo-rec-m2',
        branchId: branch1,
        postingDate: d2,
        description: '[DEMO] Month 2 Earned Membership Revenue (₹2,000)',
        lines: [
          { accountCode: '2110', debitPaise: 200000n },
          { accountCode: '4010', creditPaise: 200000n },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-rent-opex',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_EXPENSE',
        sourceEntityId: 'demo-rent-m2',
        branchId: branch1,
        postingDate: d2,
        description: '[DEMO] Monthly Facility Rent, Electricity & Salaries Paid',
        lines: [
          { accountCode: '6010', debitPaise: 12000000n },
          { accountCode: '6020', debitPaise: 2500000n },
          { accountCode: '6030', debitPaise: 8500000n },
          { accountCode: '1020', creditPaise: 23000000n },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-recog-m3',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_RECOG',
        sourceEntityId: 'demo-rec-m3',
        branchId: branch1,
        postingDate: d3,
        description: '[DEMO] Month 3 Earned Membership Revenue (₹2,000)',
        lines: [
          { accountCode: '2110', debitPaise: 200000n },
          { accountCode: '4010', creditPaise: 200000n },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-depreciation',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_DEPR',
        sourceEntityId: 'demo-depr-m3',
        branchId: branch1,
        entryType: 'ADJUSTMENT' as const,
        postingDate: d3,
        description: '[DEMO] Monthly Equipment Depreciation (Non-Cash)',
        lines: [
          { accountCode: '6100', debitPaise: 1250000n },
          { accountCode: '1519', creditPaise: 1250000n },
        ],
      },
      {
        idempotencyKey: 'demo-seed-v1-owner-draw',
        sourceType: 'DEMO_SEED' as const,
        sourceEntityType: 'DEMO_DRAW',
        sourceEntityId: 'demo-draw-m3',
        postingDate: d3,
        description: '[DEMO] Owner Profit Drawing Distribution',
        lines: [
          { accountCode: '3030', debitPaise: 5000000n },
          { accountCode: '1020', creditPaise: 5000000n },
        ],
      },
    ];

    let createdCount = 0;
    for (const ev of events) {
      const res = await this.postingService.postInternalEvent({
        organizationId: organization.id,
        legalEntityId: legalEntity.id,
        actorUserId,
        sourceModule: 'ACCOUNTING_DEMO_SEED',
        isDemoData: true,
        ...ev,
      });
      if (!res.idempotentReplay) {
        createdCount++;
      }
    }

    await this.prisma.accountingSettings.update({
      where: { legalEntityId: legalEntity.id },
      data: { isDemoDatasetPresent: true },
    });

    return {
      banner: 'SAMPLE ACCOUNTING DEMO DATASET — EXPLICITLY LABELED FOR EVALUATION ONLY',
      legalEntityId: legalEntity.id,
      entriesCreated: createdCount,
      totalDemoEntries: events.length,
    };
  }
}
