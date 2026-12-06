import { ConflictException, ForbiddenException, HttpException } from '@nestjs/common';
import { ForgeIntelligenceService } from './forge-intelligence.service';
import { TrainerWorkspaceService } from '../space/trainer-workspace.service';
import { computeKpiRatios, sanitizeCsvFormulaCell } from '../owner/analytics/owner-bi.service';
import { AuthService } from '../auth/auth.service';

describe('M5–M6 Shared FORGE Intelligence, Trainer Workspace, HRMS Payroll & Owner BI Unit Suite', () => {
  describe('ForgeIntelligenceService', () => {
    const makeService = (overrides?: { prisma?: any; ownerAccess?: any }) => {
      const prismaMock = overrides?.prisma ?? {
        gymMembership: { findFirst: jest.fn().mockResolvedValue(null) },
        workoutSession: { findMany: jest.fn().mockResolvedValue([]) },
        foodLog: { findMany: jest.fn().mockResolvedValue([]) },
        nutritionTarget: { findUnique: jest.fn().mockResolvedValue(null) },
      };
      const ownerAccessMock = overrides?.ownerAccess ?? {
        resolveAccess: jest.fn().mockResolvedValue({ organizationId: 'org-1' }),
      };
      return new ForgeIntelligenceService(prismaMock, ownerAccessMock);
    };

    it('ranks knee-friendly glute exercises above high-impact jump exercises', () => {
      const svc = makeService();
      const gluteBridge = svc.scoreExerciseMatch(
        {
          name: 'Barbell Glute Bridge',
          section: 'Legs and Glutes',
          muscleSection: 'Glutes',
          primaryMuscles: 'Gluteus Maximus, Hamstrings',
          analysis: 'Floor hip extension with low knee shear.',
        },
        'knee friendly glutes',
      );
      const boxJump = svc.scoreExerciseMatch(
        {
          name: 'Plyometric Box Jump',
          section: 'Legs and Glutes',
          muscleSection: 'Quads and Glutes',
          primaryMuscles: 'Quadriceps, Glutes',
          analysis: 'Explosive jumping drill.',
        },
        'knee friendly glutes',
      );
      expect(gluteBridge.score).toBeGreaterThan(boxJump.score);
      expect(gluteBridge.score).toBeGreaterThan(0);
    });

    it('enforces Trainer-Client assignment isolation (403) before generating AI program drafts', async () => {
      const svc = makeService();
      await expect(
        svc.draftTrainerProgram(
          { userId: 'trainer-1', role: 'TRAINER' } as any,
          { clientId: 'unassigned-client', goal: 'Hypertrophy', daysPerWeek: 4 },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('classifies high-intent leads as HOT_FOLLOW_UP and cold leads as LOW_PRIORITY', () => {
      const svc = makeService();
      const hot = svc.classifyLeadSignals({
        leadId: 'lead-hot',
        hasTrialBooking: true,
        daysSinceLastTouch: 1,
        hasPhoneOrEmail: true,
        status: 'OPEN',
        estimatedValuePaise: 1_500_000n,
      });
      expect(hot.classification).toBe('HOT_FOLLOW_UP');
      expect(hot.score).toBeGreaterThanOrEqual(75);

      const cold = svc.classifyLeadSignals({
        leadId: 'lead-cold',
        hasTrialBooking: false,
        daysSinceLastTouch: 5,
        hasPhoneOrEmail: false,
        status: 'OPEN',
        estimatedValuePaise: 0n,
      });
      expect(cold.classification).toBe('LOW_PRIORITY');
      expect(cold.score).toBeLessThan(50);
    });

    it('enforces per-user daily AI quota with HTTP 429', async () => {
      const prev = process.env.GEMINI_DAILY_LIMIT_PER_USER;
      process.env.GEMINI_DAILY_LIMIT_PER_USER = '1';
      try {
        const svc = makeService();
        const first = await svc.askClientAssistant(
          { userId: 'quota-user-1', role: 'CLIENT' } as any,
          { message: 'How is my protein?', language: 'en' },
        );
        expect(first.quotaRemaining).toBe(0);
        await expect(
          svc.askClientAssistant(
            { userId: 'quota-user-1', role: 'CLIENT' } as any,
            { message: 'Another question', language: 'en' },
          ),
        ).rejects.toThrow(HttpException);
      } finally {
        if (prev === undefined) delete process.env.GEMINI_DAILY_LIMIT_PER_USER;
        else process.env.GEMINI_DAILY_LIMIT_PER_USER = prev;
      }
    });
  });

  describe('TrainerWorkspaceService (M5)', () => {
    const trainerUser = { userId: 'trainer-1', name: 'Coach Arjun', role: 'TRAINER' } as any;
    const gatewayMock: any = { emitNewMessage: jest.fn() };

    it('rejects overlapping PT appointments with 409 Conflict', async () => {
      const prismaMock: any = {
        trainingAppointment: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'existing-appt',
            scheduledStartAt: new Date('2026-12-10T10:00:00.000Z'),
            scheduledEndAt: new Date('2026-12-10T11:00:00.000Z'),
          }),
        },
      };
      const svc = new TrainerWorkspaceService(prismaMock, gatewayMock);
      await expect(
        svc.bookAppointment(trainerUser, {
          organizationId: 'org-1',
          branchId: 'br-1',
          customerId: 'cust-1',
          scheduledStartAt: '2026-12-10T10:30:00.000Z',
          scheduledEndAt: '2026-12-10T11:30:00.000Z',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('writes single idempotent SESSION_COMPLETED PT ledger deduction on repeated completion', async () => {
      const ledgerCreate = jest.fn().mockResolvedValue({ id: 'led-1' });
      const ledgerFindFirst = jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'led-1' });

      const prismaMock: any = {
        trainingAppointment: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'appt-99',
            organizationId: 'org-1',
            branchId: 'br-1',
            customerId: 'cust-1',
            trainerUserId: 'trainer-1',
            packageContractId: 'pkg-1',
            status: 'SCHEDULED',
            completedAt: null,
            cancelledAt: null,
            cancellationReason: null,
          }),
          update: jest.fn().mockResolvedValue({ id: 'appt-99', status: 'COMPLETED' }),
        },
        ptPackageLedger: {
          findFirst: ledgerFindFirst,
          create: ledgerCreate,
        },
      };

      const svc = new TrainerWorkspaceService(prismaMock, gatewayMock);
      await svc.updateAppointmentStatus(trainerUser, 'appt-99', { status: 'COMPLETED' });
      await svc.updateAppointmentStatus(trainerUser, 'appt-99', { status: 'COMPLETED' });
      expect(ledgerCreate).toHaveBeenCalledTimes(1);
    });
  });

  describe('OwnerBiService — KPI Ratio Formulas (Phase 10)', () => {
    it('computes accurate margins, retention/churn, and conversion with zero-denominator safety', () => {
      const res = computeKpiRatios({
        collectedPaise: 10_000_000n,
        expensesPaise: 6_500_000n,
        activeMembers: 85,
        expiredMembersInWindow: 15,
        totalLeads: 40,
        convertedLeads: 10,
      });
      expect(res.netMarginPaise).toBe(3_500_000n);
      expect(res.profitMarginPct).toBe(35);
      expect(res.retentionRatePct).toBe(85);
      expect(res.churnRatePct).toBe(15);
      expect(res.leadConversionPct).toBe(25);

      const empty = computeKpiRatios({
        collectedPaise: 0n,
        expensesPaise: 0n,
        activeMembers: 0,
        expiredMembersInWindow: 0,
        totalLeads: 0,
        convertedLeads: 0,
      });
      expect(empty.profitMarginPct).toBe(0);
      expect(empty.retentionRatePct).toBe(0);
      expect(empty.leadConversionPct).toBe(0);
    });

    it('neutralizes CSV spreadsheet formula injection payloads including negative currency values', () => {
      expect(sanitizeCsvFormulaCell('=HYPERLINK("http://evil")')).toBe('"\'=HYPERLINK(""http://evil"")"');
      expect(sanitizeCsvFormulaCell('+SUM(A1:A5)')).toBe('"\'+SUM(A1:A5)"');
      expect(sanitizeCsvFormulaCell('-₹500.00')).toBe('"\'-₹500.00"');
      expect(sanitizeCsvFormulaCell('@cmd')).toBe('"\'@cmd"');
      expect(sanitizeCsvFormulaCell('₹145000.00')).toBe('"₹145000.00"');
    });
  });

  describe('M8-V Hardening Regression Verification (Branch Isolation, Auth Integrity)', () => {
    it('scopes Owner Assistant CRM lead metrics strictly by branchId when branch scope is active', async () => {
      const crmCount = jest.fn().mockResolvedValue(4);
      const prismaMock: any = {
        membershipContract: { count: jest.fn().mockResolvedValue(20) },
        invoice: { aggregate: jest.fn().mockResolvedValue({ _sum: { outstandingPaise: 0n }, _count: { id: 0 } }) },
        crmLeadRecord: { count: crmCount },
        warehouseStock: { count: jest.fn().mockResolvedValue(1) },
      };
      const ownerAccessMock: any = {
        resolveAccess: jest.fn().mockResolvedValue({ organizationId: 'org-1' }),
      };
      const svc = new ForgeIntelligenceService(prismaMock, ownerAccessMock);

      await svc.askOwnerAssistant({ userId: 'owner-1', role: 'OWNER' } as any, 'org-1', {
        question: 'Summarize branch KPIs',
        branchId: 'branch-chennai-south',
      });
      expect(crmCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: 'org-1',
            branchId: 'branch-chennai-south',
          }),
        }),
      );
    });

    it('rejects Google Sign-In auto-merge when an existing account matches email without matching googleId', async () => {
      const prevClientId = process.env.GOOGLE_CLIENT_ID;
      process.env.GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
      const origFetch = global.fetch;
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          aud: 'test-google-client-id.apps.googleusercontent.com',
          email: 'owner@forgegym.in',
          email_verified: 'true',
          sub: 'google-sub-attacker-999',
          name: 'Attacker',
        }),
      }) as any;

      try {
        const prismaMock: any = {
          user: {
            findUnique: jest.fn().mockImplementation(({ where }: any) => {
              if (where.googleId) return Promise.resolve(null);
              if (where.email) {
                return Promise.resolve({
                  id: 'existing-owner-id',
                  email: 'owner@forgegym.in',
                  googleId: null,
                  role: 'OWNER',
                });
              }
              return Promise.resolve(null);
            }),
            update: jest.fn(),
          },
        };
        const jwtMock: any = { sign: jest.fn() };
        const authService = new AuthService(prismaMock, jwtMock);

        await expect(
          authService.googleLogin({ idToken: 'a'.repeat(40) }),
        ).rejects.toThrow(ConflictException);
        expect(prismaMock.user.update).not.toHaveBeenCalled();
      } finally {
        global.fetch = origFetch;
        if (prevClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
        else process.env.GOOGLE_CLIENT_ID = prevClientId;
      }
    });
  });
});
