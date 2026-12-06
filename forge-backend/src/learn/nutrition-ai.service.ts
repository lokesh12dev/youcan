import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface BarcodeLookupResult {
  found: boolean;
  barcode: string;
  source: 'OPEN_FOOD_FACTS';
  itemName?: string;
  brand?: string | null;
  servingDescription?: string | null;
  calories?: number;
  proteinGrams?: number;
  carbsGrams?: number;
  fatsGrams?: number;
  requiresUserConfirmation: true;
}

export interface VisionNutritionScanResult {
  provider: 'GEMINI_VISION';
  mode: 'LABEL' | 'PHOTO';
  itemName: string;
  servingDescription: string;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatsGrams: number;
  confidence: 'LOW' | 'MEDIUM' | 'HIGH';
  notes: string;
  requiresUserConfirmation: true;
}

export interface NutritionAssistantReply {
  provider: 'GEMINI';
  answer: string;
  contextSummary: {
    dailyCaloriesTarget: number;
    proteinTargetGrams: number;
    loggedCaloriesToday: number;
    loggedProteinToday: number;
    remainingCalories: number;
    remainingProteinGrams: number;
    goal: string | null;
  };
  disclaimer: string;
}

@Injectable()
export class NutritionAiService {
  private readonly dailyUsageCounts = new Map<string, number>();

  constructor(private readonly prisma: PrismaService) {}

  private getGeminiApiKey(): string {
    return (process.env.GEMINI_API_KEY || '').trim();
  }

  private getDailyAiLimit(): number {
    const raw = Number(process.env.GEMINI_DAILY_LIMIT_PER_USER || '20');
    return Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), 500) : 20;
  }

  /**
   * Enforces a per-user daily request cap to prevent abuse and runaway AI spend.
   */
  enforceDailyAiQuota(userId: string): { used: number; limit: number } {
    const dayKey = `${userId}:${new Date().toISOString().slice(0, 10)}`;
    const limit = this.getDailyAiLimit();
    const current = this.dailyUsageCounts.get(dayKey) ?? 0;
    if (current >= limit) {
      throw new HttpException(
        `Daily AI usage limit reached (${limit} requests/day). Continue logging manually or try again tomorrow.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const next = current + 1;
    this.dailyUsageCounts.set(dayKey, next);
    return { used: next, limit };
  }

  getAiStatus() {
    const keyConfigured = Boolean(this.getGeminiApiKey());
    return {
      provider: 'GEMINI',
      configured: keyConfigured,
      scannerVisionEnabled: keyConfigured,
      nutritionAssistantEnabled: keyConfigured,
      barcodeLookupProvider: 'OPEN_FOOD_FACTS',
      dailyLimitPerUser: this.getDailyAiLimit(),
      mode: keyConfigured ? 'SERVER_SIDE_GEMINI' : 'UNCONFIGURED_FAIL_CLOSED',
    };
  }

  async lookupBarcode(rawCode: string): Promise<BarcodeLookupResult> {
    const code = rawCode.trim();
    if (!/^\d{8,14}$/.test(code)) {
      throw new BadRequestException(
        'Invalid barcode format. Expected an 8 to 14 digit numeric EAN/UPC code.',
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'ForgeFitnessBackend/1.0',
          },
          signal: controller.signal,
        },
      );
      if (response.status === 404) {
        return {
          found: false,
          barcode: code,
          source: 'OPEN_FOOD_FACTS',
          requiresUserConfirmation: true,
        };
      }
      if (!response.ok) {
        throw new ServiceUnavailableException(
          `Barcode catalog temporarily unavailable (HTTP ${response.status}). Enter values manually.`,
        );
      }

      const payload = (await response.json()) as {
        status?: number;
        product?: {
          product_name?: string;
          brands?: string;
          serving_size?: string;
          nutriments?: Record<string, number | string | undefined>;
        };
      };

      if (payload.status !== 1 || !payload.product) {
        return {
          found: false,
          barcode: code,
          source: 'OPEN_FOOD_FACTS',
          requiresUserConfirmation: true,
        };
      }

      const n = payload.product.nutriments ?? {};
      const num = (key: string) => {
        const val = Number(n[key]);
        return Number.isFinite(val) && val >= 0 ? Math.round(val) : 0;
      };

      return {
        found: true,
        barcode: code,
        source: 'OPEN_FOOD_FACTS',
        itemName: payload.product.product_name?.trim() || `Packaged Item (${code})`,
        brand: payload.product.brands?.trim() || null,
        servingDescription: payload.product.serving_size?.trim() || '100 g',
        calories: num('energy-kcal_serving') || num('energy-kcal_100g'),
        proteinGrams: num('proteins_serving') || num('proteins_100g'),
        carbsGrams: num('carbohydrates_serving') || num('carbohydrates_100g'),
        fatsGrams: num('fat_serving') || num('fat_100g'),
        requiresUserConfirmation: true,
      };
    } catch (err) {
      if (err instanceof BadRequestException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      throw new ServiceUnavailableException(
        'Could not reach Open Food Facts barcode lookup service. Please enter nutrition values manually.',
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  async scanNutritionImage(params: {
    userId?: string;
    mode: 'LABEL' | 'PHOTO';
    mimeType: string;
    imageBase64: string;
    hint?: string;
  }): Promise<VisionNutritionScanResult> {
    const apiKey = this.getGeminiApiKey();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'Server-side Gemini Vision is not configured on this environment (GEMINI_API_KEY missing). Please enter nutrition values manually.',
      );
    }

    const cleanMime = params.mimeType.trim().toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(cleanMime)) {
      throw new BadRequestException(
        'Unsupported image MIME type. Use image/jpeg, image/png, or image/webp.',
      );
    }

    const strippedBase64 = params.imageBase64.replace(/^data:[^;]+;base64,/, '').trim();
    if (strippedBase64.length < 32 || strippedBase64.length > 6_000_000) {
      throw new BadRequestException('Image payload must be a valid base64 image under ~4.5 MB.');
    }

    if (params.userId) {
      this.enforceDailyAiQuota(params.userId);
    }

    const instruction =
      params.mode === 'LABEL'
        ? 'Extract nutrition facts from this packaged food label. Return ONLY valid JSON with keys: itemName (string), servingDescription (string), calories (integer), proteinGrams (integer), carbsGrams (integer), fatsGrams (integer), confidence ("LOW"|"MEDIUM"|"HIGH"), notes (string).'
        : 'Estimate the food/meal in this photograph with honest uncertainty. Return ONLY valid JSON with keys: itemName (string), servingDescription (string), calories (integer), proteinGrams (integer), carbsGrams (integer), fatsGrams (integer), confidence ("LOW"|"MEDIUM"|"HIGH"), notes (string).';

    const promptText = params.hint
      ? `${instruction} User hint: ${params.hint.slice(0, 140)}`
      : instruction;

    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let response: Response;
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: promptText },
                  { inlineData: { mimeType: cleanMime, data: strippedBase64 } },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.1,
            },
          }),
        },
      );
    } catch {
      throw new ServiceUnavailableException(
        'Gemini Vision timed out or could not be reached. Please enter nutrition values manually.',
      );
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `Gemini Vision request failed (HTTP ${response.status}). Please enter nutrition values manually.`,
      );
    }

    const body = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawJson = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) {
      throw new ServiceUnavailableException('Gemini Vision returned an empty response.');
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      throw new ServiceUnavailableException('Gemini Vision returned non-JSON output.');
    }

    const clampInt = (v: unknown, max: number) => {
      const n = Math.round(Number(v));
      return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0;
    };
    const rawConf = String(parsed.confidence || 'MEDIUM').toUpperCase();
    const confidence: 'LOW' | 'MEDIUM' | 'HIGH' =
      rawConf === 'HIGH' || rawConf === 'LOW' ? rawConf : 'MEDIUM';

    return {
      provider: 'GEMINI_VISION',
      mode: params.mode,
      itemName: String(parsed.itemName || 'Scanned Food Item').slice(0, 140),
      servingDescription: String(parsed.servingDescription || '1 serving').slice(0, 80),
      calories: clampInt(parsed.calories, 10000),
      proteinGrams: clampInt(parsed.proteinGrams, 500),
      carbsGrams: clampInt(parsed.carbsGrams, 1000),
      fatsGrams: clampInt(parsed.fatsGrams, 500),
      confidence,
      notes: String(
        parsed.notes || 'Verify serving size and macros before saving to your Food Diary.',
      ).slice(0, 260),
      requiresUserConfirmation: true,
    };
  }

  async askNutritionAssistant(
    userId: string,
    question: string,
  ): Promise<NutritionAssistantReply> {
    const cleanQuestion = question.trim();
    if (cleanQuestion.length < 2 || cleanQuestion.length > 600) {
      throw new BadRequestException('Question must be between 2 and 600 characters.');
    }

    const apiKey = this.getGeminiApiKey();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'Nutrition Assistant is unavailable because server-side GEMINI_API_KEY is not configured.',
      );
    }

    this.enforceDailyAiQuota(userId);

    const today = new Date().toISOString().slice(0, 10);
    const [user, target, logs] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { onboardingGoal: true, weightKg: true, heightCm: true },
      }),
      this.prisma.nutritionTarget.findUnique({ where: { userId } }),
      this.prisma.foodLog.findMany({
        where: { userId, loggedDate: today },
        select: { itemName: true, calories: true, proteinGrams: true, carbsGrams: true, fatsGrams: true },
      }),
    ]);

    const dailyCaloriesTarget = target?.dailyCalories ?? 2200;
    const proteinTargetGrams = target?.proteinGrams ?? 150;
    const loggedCaloriesToday = logs.reduce((sum, l) => sum + l.calories, 0);
    const loggedProteinToday = logs.reduce((sum, l) => sum + l.proteinGrams, 0);
    const remainingCalories = Math.max(0, dailyCaloriesTarget - loggedCaloriesToday);
    const remainingProteinGrams = Math.max(0, proteinTargetGrams - loggedProteinToday);

    const systemPrompt = [
      'You are the FORGE Fitness Nutrition Assistant. Give concise, practical, evidence-based Indian and global nutrition advice.',
      'Do not provide medical diagnoses or prescriptions.',
      `User goal: ${user?.onboardingGoal ?? 'General Fitness'}.`,
      `Today targets: ${dailyCaloriesTarget} kcal, ${proteinTargetGrams}g protein.`,
      `Logged today: ${loggedCaloriesToday} kcal, ${loggedProteinToday}g protein (${logs.length} meals).`,
      `Remaining today: ${remainingCalories} kcal, ${remainingProteinGrams}g protein.`,
    ].join(' ');

    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let response: Response;
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: `${systemPrompt}\n\nUser question: ${cleanQuestion}` }],
              },
            ],
            generationConfig: {
              temperature: 0.4,
              maxOutputTokens: 450,
            },
          }),
        },
      );
    } catch {
      throw new ServiceUnavailableException(
        'Gemini Nutrition Assistant timed out or could not be reached. Please try again later.',
      );
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `Gemini Nutrition Assistant request failed (HTTP ${response.status}).`,
      );
    }

    const body = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const answer = body.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!answer) {
      throw new ServiceUnavailableException('Gemini returned an empty assistant response.');
    }

    return {
      provider: 'GEMINI',
      answer,
      contextSummary: {
        dailyCaloriesTarget,
        proteinTargetGrams,
        loggedCaloriesToday,
        loggedProteinToday,
        remainingCalories,
        remainingProteinGrams,
        goal: user?.onboardingGoal ?? null,
      },
      disclaimer:
        'Educational nutrition guidance only — not medical advice. Confirm macro estimates before logging.',
    };
  }
}
