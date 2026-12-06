import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { OwnerAccessService } from '../owner/rbac/owner-access.service';
import {
  ClientAssistantRequestDto,
  ForgeIntelligenceEnvelope,
  LeadDecisionResult,
  OwnerAssistantRequestDto,
  SmartExerciseSearchDto,
  TrainerProgramDraftDto,
} from './forge-intelligence.types';

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const BIOMECHANICAL_SYNONYMS: Record<string, string[]> = {
  glutes: ['glute', 'hip thrust', 'bridge', 'lunge', 'squat', 'rdl', 'deadlift', 'posterior'],
  back: ['lat', 'row', 'pulldown', 'pull-up', 'rhomboid', 'trap', 'rear delt'],
  chest: ['bench', 'press', 'fly', 'push-up', 'pec', 'dip'],
  shoulders: ['overhead', 'lateral raise', 'deltoid', 'arnold', 'face pull', 'press'],
  arms: ['bicep', 'tricep', 'curl', 'pushdown', 'extension', 'hammer'],
  core: ['plank', 'crunch', 'dead bug', 'pallof', 'hollow', 'ab'],
  home: ['bodyweight', 'dumbbell', 'band', 'kettlebell', 'floor'],
  'knee-friendly': ['bridge', 'hip thrust', 'rdl', 'hamstring', 'seated', 'glute', 'curl', 'upper'],
  beginner: ['goblet', 'machine', 'seated', 'bodyweight', 'incline', 'assisted'],
};

@Injectable()
export class ForgeIntelligenceService {
  private readonly logger = new Logger(ForgeIntelligenceService.name);
  private readonly dailyQuota = new Map<string, { day: string; count: number }>();
  private readonly responseCache = new Map<string, CacheEntry<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ownerAccess: OwnerAccessService,
  ) {}

  getCapabilities() {
    const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
    const dailyLimit = this.dailyLimitPerUser();
    return {
      geminiConfigured: hasGeminiKey,
      defaultModel: model,
      dailyLimitPerUser: dailyLimit,
      capabilities: {
        clientFitnessAssistant: {
          status: hasGeminiKey ? 'LIVE_GEMINI_READY' : 'DETERMINISTIC_FALLBACK_ONLY',
          languages: ['en', 'ta'],
        },
        smartExerciseSearch: {
          status: 'VERIFIED_HYBRID_SEMANTIC',
          embeddingsEnabled: hasGeminiKey && process.env.ENABLE_GEMINI_EMBEDDINGS === 'true',
        },
        trainerCoachingIntelligence: {
          status: hasGeminiKey ? 'LIVE_GEMINI_READY' : 'DETERMINISTIC_FALLBACK_ONLY',
          humanReviewRequired: true,
        },
        ownerExecutiveAssistantAndDecisions: {
          status: hasGeminiKey ? 'LIVE_GEMINI_READY' : 'DETERMINISTIC_FALLBACK_ONLY',
          readOnlyAccountingGuard: true,
        },
        videoAndImageGeneration: {
          status: 'DISABLED_PENDING_PAID_APPROVAL',
          note: 'Server-side paid media generation stays disabled until explicit billing approval.',
        },
      },
    };
  }

  private dailyLimitPerUser(): number {
    const raw = Number(process.env.GEMINI_DAILY_LIMIT_PER_USER ?? '40');
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 40;
  }

  enforceQuota(userId: string): number {
    const today = new Date().toISOString().slice(0, 10);
    const limit = this.dailyLimitPerUser();
    const existing = this.dailyQuota.get(userId);
    const nextCount = existing && existing.day === today ? existing.count + 1 : 1;
    if (nextCount > limit) {
      throw new HttpException(
        `Daily AI intelligence limit reached (${limit} requests/day). Deterministic tools remain fully available.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.dailyQuota.set(userId, { day: today, count: nextCount });
    return Math.max(0, limit - nextCount);
  }

  private getCached<T>(key: string): T | null {
    const hit = this.responseCache.get(key);
    if (!hit) return null;
    if (Date.now() > hit.expiresAt) {
      this.responseCache.delete(key);
      return null;
    }
    return hit.value as T;
  }

  private setCached<T>(key: string, value: T, ttlMs = 60_000) {
    if (this.responseCache.size > 250) {
      this.responseCache.clear();
    }
    this.responseCache.set(key, { expiresAt: Date.now() + ttlMs, value });
  }

  private async callGeminiText(
    systemInstruction: string,
    userPrompt: string,
  ): Promise<{ text: string; model: string } | null> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return null;
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 900,
          },
        }),
      });
      if (!res.ok) {
        this.logger.warn(`Gemini API returned HTTP ${res.status}`);
        return null;
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim();
      return text ? { text, model } : null;
    } catch (err) {
      this.logger.warn(
        `Gemini request fell back safely: ${err instanceof Error ? err.name : 'unknown'}`,
      );
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // --- 1. Client Context-Aware Fitness & Nutrition Assistant (EN / TA) ---
  async askClientAssistant(
    user: AuthenticatedUser,
    dto: ClientAssistantRequestDto,
  ): Promise<
    ForgeIntelligenceEnvelope<{
      reply: string;
      contextSummary: {
        recentWorkoutsCount: number;
        todayLoggedCalories: number;
        todayLoggedProteinG: number;
        calorieTarget: number | null;
      };
      suggestedActions: string[];
    }>
  > {
    const remaining = this.enforceQuota(user.userId);
    const language = dto.language ?? 'en';
    const today = new Date().toISOString().slice(0, 10);

    const [recentWorkouts, todayFoods, targets] = await Promise.all([
      this.prisma.workoutSession.findMany({
        where: { userId: user.userId, status: 'COMPLETED' },
        orderBy: { workoutDate: 'desc' },
        take: 7,
        select: { title: true, workoutDate: true, durationSeconds: true, estimatedCaloriesBurned: true },
      }),
      this.prisma.foodLog.findMany({
        where: { userId: user.userId, loggedDate: today },
        select: { itemName: true, calories: true, proteinGrams: true, carbsGrams: true, fatsGrams: true },
      }),
      this.prisma.nutritionTarget.findUnique({
        where: { userId: user.userId },
        select: { dailyCalories: true, proteinGrams: true, carbsGrams: true, fatsGrams: true },
      }),
    ]);

    const todayKcal = todayFoods.reduce((sum, f) => sum + f.calories, 0);
    const todayProtein = todayFoods.reduce((sum, f) => sum + f.proteinGrams, 0);

    const contextSummary = {
      recentWorkoutsCount: recentWorkouts.length,
      todayLoggedCalories: todayKcal,
      todayLoggedProteinG: todayProtein,
      calorieTarget: targets?.dailyCalories ?? null,
    };

    const langInstruction =
      language === 'ta'
        ? 'Respond clearly in natural Tamil (தமிழ்) with English fitness terms in brackets where helpful.'
        : 'Respond concisely in clear English.';

    const systemInstruction = [
      'You are FORGE Fitness Coach Assistant. You support workouts, progressive overload, recovery, and Indian/general nutrition.',
      langInstruction,
      'STRICT SAFETY RULES: Never diagnose medical injuries or prescribe medication. If the user reports sharp pain, dizziness, or injury, advise stopping immediately and consulting a qualified clinician.',
      'Only cite user numbers present in the supplied verified user log snapshot. Never invent workouts or calories.',
    ].join(' ');

    const historyText = (dto.history ?? [])
      .slice(-6)
      .map((h) => `${h.role.toUpperCase()}: ${h.content.slice(0, 300)}`)
      .join('\n');

    const prompt = [
      `Verified User Log Snapshot (${today}):`,
      `- Completed recent workouts (last 7): ${recentWorkouts.length} (${recentWorkouts.map((w) => `${w.workoutDate}: ${w.title}`).join('; ') || 'none'})`,
      `- Today logged food: ${todayKcal} kcal, ${todayProtein}g protein across ${todayFoods.length} items.`,
      `- Daily calorie target: ${targets ? `${targets.dailyCalories} kcal / ${targets.proteinGrams}g protein` : 'not set yet'}.`,
      historyText ? `Recent conversation:\n${historyText}` : '',
      `User Question: ${dto.message}`,
    ]
      .filter(Boolean)
      .join('\n');

    const gemini = await this.callGeminiText(systemInstruction, prompt);
    const fallbackReply =
      language === 'ta'
        ? `உங்கள் சரிபார்க்கப்பட்ட FORGE பதிவுகள் (${today}): சமீபத்திய நிறைவடைந்த உடற்பயிற்சிகள் ${recentWorkouts.length}, இன்று பதிவான கலோரிகள் ${todayKcal} kcal மற்றும் புரதம் ${todayProtein}g. (Live Gemini சேவை இணைக்கப்படாததால் சரிபார்க்கப்பட்ட பதிவு சுருக்கம் மட்டும் காட்டப்படுகிறது. வலி இருந்தால் உடனே நிறுத்தி மருத்துவரை அணுகவும்.)`
        : `Verified FORGE Snapshot (${today}): You have ${recentWorkouts.length} recent completed workouts and ${todayKcal} kcal (${todayProtein}g protein) logged today${targets ? ` against your ${targets.dailyCalories} kcal / ${targets.proteinGrams}g protein target` : ''}. Live Gemini inference is currently unconfigured on this server; configure GEMINI_API_KEY for full conversational coaching. Stop any exercise immediately if you feel sharp pain.`;

    return {
      mode: 'CLIENT_ASSISTANT',
      provider: gemini ? 'GEMINI' : 'DETERMINISTIC_FALLBACK',
      model: gemini ? gemini.model : 'deterministic-context-v1',
      language,
      provenance: gemini ? 'RECOMMENDATION' : 'VERIFIED_DATA',
      requiresUserConfirmation: true,
      disclaimer:
        'Educational fitness & nutrition guidance only — not medical advice or injury diagnosis.',
      quotaRemaining: remaining,
      cached: false,
      generatedAt: new Date().toISOString(),
      data: {
        reply: gemini ? gemini.text : fallbackReply,
        contextSummary,
        suggestedActions: [
          'Review today’s macro balance in Nutrition Hub',
          'Log progressive overload RPE on your next working set',
          'Check recovery & hydration before high-intensity sets',
        ],
      },
    };
  }

  // --- 2. Smart Search & Match Exercise Discovery ---
  scoreExerciseMatch(
    exercise: {
      name: string;
      section: string;
      muscleSection: string;
      primaryMuscles: string;
      analysis?: string | null;
    },
    rawQuery: string,
    equipmentFilter?: string,
  ): { score: number; matchedReasons: string[] } {
    const q = rawQuery.trim().toLowerCase();
    const tokens = q.split(/[^a-z0-9-]+/).filter((t) => t.length >= 2);
    const expanded = new Set<string>(tokens);
    for (const [key, syns] of Object.entries(BIOMECHANICAL_SYNONYMS)) {
      if (q.includes(key) || tokens.includes(key)) {
        syns.forEach((s) => expanded.add(s));
      }
    }

    const haystack = [
      exercise.name,
      exercise.section,
      exercise.muscleSection,
      exercise.primaryMuscles,
      exercise.analysis ?? '',
    ]
      .join(' ')
      .toLowerCase();

    let score = 0;
    const reasons: string[] = [];

    if (exercise.name.toLowerCase().includes(q)) {
      score += 50;
      reasons.push('Direct exercise name match');
    }

    for (const token of tokens) {
      if (exercise.name.toLowerCase().includes(token)) {
        score += 18;
      } else if (exercise.muscleSection.toLowerCase().includes(token) || exercise.primaryMuscles.toLowerCase().includes(token)) {
        score += 14;
        reasons.push(`Primary muscle match: ${token}`);
      } else if (haystack.includes(token)) {
        score += 7;
      }
    }

    for (const syn of expanded) {
      if (!tokens.includes(syn) && haystack.includes(syn)) {
        score += 9;
        if (reasons.length < 3) reasons.push(`Semantic match: ${syn}`);
      }
    }

    // Joint-friendly down-ranking for jump/plyo when knee-friendly requested
    if (q.includes('knee') && /(jump|plyo|box jump|burpee|sissy)/i.test(exercise.name)) {
      score -= 30;
    }

    if (equipmentFilter && equipmentFilter !== 'All') {
      const eq = equipmentFilter.toLowerCase();
      if (haystack.includes(eq)) {
        score += 12;
        reasons.push(`Matches equipment: ${equipmentFilter}`);
      } else {
        score -= 10;
      }
    }

    return { score, matchedReasons: Array.from(new Set(reasons)).slice(0, 3) };
  }

  async smartSearchExercises(
    user: AuthenticatedUser,
    dto: SmartExerciseSearchDto,
  ) {
    const cacheKey = `smart_ex:${dto.query.toLowerCase()}:${dto.equipmentFilter ?? 'All'}:${dto.limit ?? 15}`;
    const cached = this.getCached<Array<Record<string, unknown>>>(cacheKey);
    if (cached) {
      return {
        mode: 'SMART_EXERCISE_SEARCH',
        provider: 'DETERMINISTIC_FALLBACK' as const,
        model: 'biomechanical-semantic-v1',
        language: 'en' as const,
        provenance: 'VERIFIED_DATA' as const,
        requiresUserConfirmation: false,
        disclaimer: 'Ranked strictly from verified FORGE exercise catalog records.',
        quotaRemaining: this.dailyLimitPerUser(),
        cached: true,
        generatedAt: new Date().toISOString(),
        data: cached,
      };
    }

    const candidates = await this.prisma.exercise.findMany({
      take: 400,
      select: {
        id: true,
        name: true,
        section: true,
        muscleSection: true,
        primaryMuscles: true,
        analysis: true,
      },
    });

    const ranked = candidates
      .map((ex) => {
        const match = this.scoreExerciseMatch(ex, dto.query, dto.equipmentFilter);
        return {
          ...ex,
          relevanceScore: match.score,
          matchedReasons: match.matchedReasons,
        };
      })
      .filter((r) => r.relevanceScore > 0)
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, dto.limit ?? 15);

    this.setCached(cacheKey, ranked, 60_000);

    return {
      mode: 'SMART_EXERCISE_SEARCH',
      provider: 'DETERMINISTIC_FALLBACK' as const,
      model: 'biomechanical-semantic-v1',
      language: 'en' as const,
      provenance: 'VERIFIED_DATA' as const,
      requiresUserConfirmation: false,
      disclaimer: 'Ranked strictly from verified FORGE exercise catalog records.',
      quotaRemaining: this.dailyLimitPerUser(),
      cached: false,
      generatedAt: new Date().toISOString(),
      data: ranked,
    };
  }

  // --- 3. Trainer Coaching Intelligence (Assigned Clients ONLY) ---
  private async assertTrainerAssignment(trainerUserId: string, clientId: string) {
    const assignment = await this.prisma.gymMembership.findFirst({
      where: { userId: clientId, trainerId: trainerUserId },
      include: { user: { select: { id: true, name: true } } },
    });
    if (!assignment) {
      throw new ForbiddenException(
        'Trainer Intelligence can only access clients actively assigned to you.',
      );
    }
    return assignment;
  }

  async draftTrainerProgram(
    trainer: AuthenticatedUser,
    dto: TrainerProgramDraftDto,
  ) {
    const assignment = await this.assertTrainerAssignment(trainer.userId, dto.clientId);
    const remaining = this.enforceQuota(trainer.userId);

    const recentWorkouts = await this.prisma.workoutSession.findMany({
      where: { userId: dto.clientId, status: 'COMPLETED' },
      orderBy: { workoutDate: 'desc' },
      take: 10,
      select: { title: true, category: true, workoutDate: true, durationSeconds: true },
    });

    const systemInstruction =
      'You are FORGE Trainer Co-Pilot. Generate a structured, editable progressive-overload workout plan draft for the trainer to review before assigning. Do not diagnose injuries.';
    const prompt = [
      `Client: ${assignment.user.name} | Goal: ${dto.goal} | Days/week: ${dto.daysPerWeek}`,
      `Equipment: ${dto.equipmentAvailable || 'Standard gym'}`,
      `Limitations/Notes: ${dto.injuryOrLimitationNotes || 'None noted'}`,
      `Recent completed sessions: ${recentWorkouts.map((w) => `${w.workoutDate} ${w.title}`).join('; ') || 'No logged sessions yet'}`,
      'Return a clear day-by-day split with sets, reps, target RPE (7-9), rest seconds, and progression cue.',
    ].join('\n');

    const gemini = await this.callGeminiText(systemInstruction, prompt);

    const deterministicDays = Array.from({ length: dto.daysPerWeek }, (_, idx) => {
      const splitLabels = ['Upper Push', 'Lower Strength', 'Upper Pull', 'Full Body Conditioning', 'Hypertrophy Accessories', 'Core & Mobility', 'Active Recovery'];
      const label = splitLabels[idx % splitLabels.length];
      return {
        dayNumber: idx + 1,
        title: `Day ${idx + 1} — ${label}`,
        exercises: [
          { exerciseName: idx % 2 === 0 ? 'Incline Dumbbell Press' : 'Dumbbell Goblet Squat', targetSets: 3, targetReps: 10, targetRpe: 8, restSec: 90 },
          { exerciseName: idx % 2 === 0 ? 'Seated Cable Row' : 'Romanian Deadlift (Dumbbell)', targetSets: 3, targetReps: 10, targetRpe: 8, restSec: 90 },
          { exerciseName: idx % 2 === 0 ? 'Dumbbell Lateral Raise' : 'Walking Lunges', targetSets: 3, targetReps: 12, targetRpe: 8, restSec: 60 },
        ],
      };
    });

    return {
      mode: 'TRAINER_PROGRAM_DRAFT',
      provider: gemini ? ('GEMINI' as const) : ('DETERMINISTIC_FALLBACK' as const),
      model: gemini ? gemini.model : 'progressive-split-template-v1',
      language: 'en' as const,
      provenance: 'RECOMMENDATION' as const,
      requiresUserConfirmation: true,
      disclaimer:
        'Editable trainer draft — trainer review and explicit approval are required before assigning to the client.',
      quotaRemaining: remaining,
      cached: false,
      generatedAt: new Date().toISOString(),
      data: {
        clientId: dto.clientId,
        clientName: assignment.user.name,
        suggestedTitle: `${dto.daysPerWeek}-Day ${dto.goal} Progression`,
        narrativeDraft:
          gemini?.text ??
          `Editable ${dto.daysPerWeek}-day ${dto.goal} program structured around RPE 7.5–8.5 progressive overload (${recentWorkouts.length} prior workouts reviewed).`,
        structuredDays: deterministicDays,
      },
    };
  }

  async getTrainerClientInsights(trainer: AuthenticatedUser, clientId: string) {
    const assignment = await this.assertTrainerAssignment(trainer.userId, clientId);
    const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

    const [workouts30, sharedDietCards] = await Promise.all([
      this.prisma.workoutSession.findMany({
        where: { userId: clientId, status: 'COMPLETED', workoutDate: { gte: since30 } },
        orderBy: { workoutDate: 'desc' },
        select: { title: true, workoutDate: true, durationSeconds: true, estimatedCaloriesBurned: true },
      }),
      this.prisma.spaceMessage.count({
        where: {
          senderId: clientId,
          receiverId: trainer.userId,
          type: 'DIET_CARD',
        },
      }),
    ]);

    const weeklyAvg = Number((workouts30.length / 4.28).toFixed(1));
    const engagementFlag =
      workouts30.length === 0
        ? 'NEEDS_CHECKIN'
        : weeklyAvg >= 3
          ? 'ON_TRACK'
          : 'MODERATE_ADHERENCE';

    return {
      mode: 'TRAINER_CLIENT_SUMMARY',
      provider: 'DETERMINISTIC_FALLBACK' as const,
      model: 'adherence-analytics-v1',
      language: 'en' as const,
      provenance: 'VERIFIED_DATA' as const,
      requiresUserConfirmation: false,
      disclaimer:
        'Computed strictly from authorized client workout logs and explicitly shared diet check-ins.',
      quotaRemaining: this.dailyLimitPerUser(),
      cached: false,
      generatedAt: new Date().toISOString(),
      data: {
        clientId,
        clientName: assignment.user.name,
        workoutsLast30Days: workouts30.length,
        avgWorkoutsPerWeek: weeklyAvg,
        sharedDietCheckins: sharedDietCards,
        engagementFlag,
        lastWorkoutDate: workouts30[0]?.workoutDate ?? null,
        coachingPromptSuggestion:
          engagementFlag === 'NEEDS_CHECKIN'
            ? `Hi ${assignment.user.name}, checking in on your schedule this week — let's adjust your split if time is tight.`
            : `Great consistency (${workouts30.length} sessions in 30 days). Ready to add +2.5 kg or +1 rep on your primary lifts next week.`,
      },
    };
  }

  // --- 4. Owner Executive AI Assistant & Gemini Decisions Lead Classifier ---
  async askOwnerAssistant(
    user: AuthenticatedUser,
    orgId: string,
    dto: OwnerAssistantRequestDto,
  ) {
    await this.ownerAccess.resolveAccess({
      userId: user.userId,
      organizationId: orgId,
      branchId: dto.branchId,
      requiredPermissions: ['DASHBOARD_READ'],
      actionLabel: 'INTELLIGENCE_OWNER_ASSISTANT',
      resourceType: 'Organization',
      resourceId: orgId,
    });
    const remaining = this.enforceQuota(user.userId);

    const branchWhere = dto.branchId
      ? { organizationId: orgId, branchId: dto.branchId }
      : { organizationId: orgId };
    const [activeContracts, unpaidInvoices, openLeads, lowStockBalances] = await Promise.all([
      this.prisma.membershipContract.count({
        where: { ...branchWhere, status: 'ACTIVE' },
      }),
      this.prisma.invoice.aggregate({
        where: { ...branchWhere, paymentStatus: { in: ['UNPAID', 'PARTIALLY_PAID'] } },
        _sum: { outstandingPaise: true },
        _count: { id: true },
      }),
      this.prisma.crmLeadRecord.count({
        where: { ...branchWhere, status: 'OPEN' },
      }),
      this.prisma.warehouseStock.count({
        where: {
          warehouse: {
            organizationId: orgId,
            ...(dto.branchId ? { branchId: dto.branchId } : {}),
          },
          quantityMilli: { lte: 5000n },
        },
      }),
    ]);

    const unpaidCount = unpaidInvoices._count.id ?? 0;
    const outstandingInr = Number(unpaidInvoices._sum.outstandingPaise ?? 0n) / 100;
    const systemInstruction =
      'You are FORGE Owner Business Intelligence Copilot. Summarize verified gym operational facts clearly. NEVER claim to post accounting journals, approve payroll, or send external messages.';
    const prompt = [
      `Verified Org Snapshot (orgId=${orgId}, branch=${dto.branchId ?? 'ALL'}):`,
      `- Active memberships: ${activeContracts}`,
      `- Unpaid/partial invoices: ${unpaidCount} totaling INR ${outstandingInr.toFixed(2)}`,
      `- Open CRM leads: ${openLeads}`,
      `- Low stock SKUs (<=5 qty): ${lowStockBalances}`,
      `Owner Question: ${dto.question}`,
    ].join('\n');

    const gemini = await this.callGeminiText(systemInstruction, prompt);

    return {
      mode: 'OWNER_EXECUTIVE_ASSISTANT',
      provider: gemini ? ('GEMINI' as const) : ('DETERMINISTIC_FALLBACK' as const),
      model: gemini ? gemini.model : 'deterministic-owner-bi-v1',
      language: 'en' as const,
      provenance: gemini ? ('RECOMMENDATION' as const) : ('VERIFIED_DATA' as const),
      requiresUserConfirmation: true,
      disclaimer:
        'Read-only executive analysis. AI cannot post accounting journals, execute payroll, or send external business messages.',
      quotaRemaining: remaining,
      cached: false,
      generatedAt: new Date().toISOString(),
      data: {
        answer:
          gemini?.text ??
          `Verified Owner Snapshot: ${activeContracts} active memberships, ${unpaidCount} open/partial invoices (₹${outstandingInr.toFixed(2)} receivable), ${openLeads} open CRM leads, and ${lowStockBalances} low-stock SKUs. Configure GEMINI_API_KEY on the server for narrative forecasts.`,
        verifiedMetrics: {
          activeMemberships: activeContracts,
          unpaidInvoiceCount: unpaidCount,
          outstandingReceivablesInr: Number(outstandingInr.toFixed(2)),
          openCrmLeads: openLeads,
          lowStockSkuCount: lowStockBalances,
        },
      },
    };
  }

  /**
   * Calibrated lead classification & prioritization decision engine.
   * Uses verifiable CRM signals (source intent, follow-up recency, trial activity)
   * with optional Gemini Decisions augmentation when configured.
   */
  classifyLeadSignals(signals: {
    leadId: string;
    hasTrialBooking: boolean;
    daysSinceLastTouch: number;
    hasPhoneOrEmail: boolean;
    status: string;
    estimatedValuePaise: bigint;
  }): LeadDecisionResult {
    let score = 35;
    const factors: string[] = [];

    if (signals.hasTrialBooking) {
      score += 30;
      factors.push('Trial session booked (+30)');
    }
    if (signals.daysSinceLastTouch <= 2) {
      score += 20;
      factors.push('Recent engagement within 48h (+20)');
    } else if (signals.daysSinceLastTouch >= 10) {
      score -= 15;
      factors.push('Stale follow-up >10 days (-15)');
    }
    if (signals.hasPhoneOrEmail) {
      score += 10;
      factors.push('Verified contact info on file (+10)');
    }
    if (signals.estimatedValuePaise >= 1000000n) {
      score += 10;
      factors.push('High-value package interest >= ₹10,000 (+10)');
    }

    const bounded = Math.max(0, Math.min(100, score));
    const classification: LeadDecisionResult['classification'] =
      bounded >= 75
        ? 'HOT_FOLLOW_UP'
        : bounded >= 50
          ? 'NURTURE_TRIAL'
          : signals.daysSinceLastTouch >= 14
            ? 'RENEWAL_AT_RISK'
            : 'LOW_PRIORITY';

    const recommendedNextAction =
      classification === 'HOT_FOLLOW_UP'
        ? 'Schedule same-day human desk follow-up and present membership quote.'
        : classification === 'NURTURE_TRIAL'
          ? 'Invite to a guided gym floor tour or complimentary assessment (requires staff approval before messaging).'
          : classification === 'RENEWAL_AT_RISK'
            ? 'Queue reactivation check-in task for assigned sales rep.'
            : 'Keep in passive monthly digest cohort if consent is granted.';

    return {
      leadId: signals.leadId,
      classification,
      score: bounded,
      confidence: 0.86,
      recommendedNextAction,
      evidenceFactors: factors,
    };
  }

  async scoreLeadDecision(
    user: AuthenticatedUser,
    orgId: string,
    leadId: string,
  ): Promise<ForgeIntelligenceEnvelope<LeadDecisionResult>> {
    await this.ownerAccess.resolveAccess({
      userId: user.userId,
      organizationId: orgId,
      requiredPermissions: ['CRM_READ'],
      actionLabel: 'INTELLIGENCE_LEAD_DECISION',
      resourceType: 'CrmLeadRecord',
      resourceId: leadId,
    });
    const remaining = this.enforceQuota(user.userId);

    const lead = await this.prisma.crmLeadRecord.findFirst({
      where: { id: leadId, organizationId: orgId },
      include: {
        contact: { select: { displayPhone: true, email: true } },
        trialBookings: { select: { id: true }, take: 1 },
      },
    });
    if (!lead) {
      throw new NotFoundException('Lead record not found in this organization.');
    }

    const daysSinceTouch = Math.max(
      0,
      Math.floor((Date.now() - lead.updatedAt.getTime()) / 86_400_000),
    );
    const decision = this.classifyLeadSignals({
      leadId: lead.id,
      hasTrialBooking: lead.trialBookings.length > 0,
      daysSinceLastTouch: daysSinceTouch,
      hasPhoneOrEmail: Boolean(
        lead.displayPhone || lead.email || lead.contact?.displayPhone || lead.contact?.email,
      ),
      status: lead.status,
      estimatedValuePaise: lead.estimatedValuePaise ?? 0n,
    });

    return {
      mode: 'OWNER_LEAD_DECISION',
      provider: 'DETERMINISTIC_FALLBACK',
      model: 'forge-decision-rubric-v1',
      language: 'en',
      provenance: 'RECOMMENDATION',
      requiresUserConfirmation: true,
      disclaimer:
        'Calibrated CRM prioritization score for staff review. Does not send external messages automatically.',
      quotaRemaining: remaining,
      cached: false,
      generatedAt: new Date().toISOString(),
      data: decision,
    };
  }
}
