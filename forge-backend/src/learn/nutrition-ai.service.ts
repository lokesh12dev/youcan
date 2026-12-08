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

export interface NutritionScanValues {
  itemName: string;
  servingDescription: string;
  calories: number | null;
  proteinGrams: number | null;
  carbsGrams: number | null;
  fatsGrams: number | null;
  confidence: 'LOW' | 'MEDIUM' | 'HIGH' | null;
  notes: string;
  requiresUserConfirmation: true;
}

export type NutritionScanResult = NutritionScanValues & (
  { provider: 'GEMINI_VISION'; mode: 'LABEL' | 'PHOTO' } |
  { provider: 'GEMINI'; mode: 'TEXT' }
);

const SCAN_FIELDS = 'Return only a JSON object with keys: itemName, servingDescription, calories, proteinGrams, carbsGrams, fatsGrams, confidence ("LOW"|"MEDIUM"|"HIGH"), and notes. Use nonnegative numbers for nutrition, or null for any value you cannot determine. Give all values for the same portion and state that portion. Return a null itemName if there is no identifiable food.';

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
      textMealEstimateEnabled: keyConfigured,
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
      const readNumber = (key: string) => {
        const raw = n[key];
        if (raw == null || (typeof raw === 'string' && !raw.trim())) return undefined;
        const value = Number(raw);
        return Number.isFinite(value) && value >= 0 ? Math.round(value) : undefined;
      };
      const nutrients = ['energy-kcal', 'proteins', 'carbohydrates', 'fat'];
      const perServing = nutrients.map((nutrient) => readNumber(`${nutrient}_serving`));
      const per100 = nutrients.map((nutrient) => readNumber(`${nutrient}_100g`));
      const serving = payload.product.serving_size?.trim();
      const useServing = Boolean(serving) && (
        perServing.every((value) => value !== undefined) ||
        (per100.every((value) => value === undefined) &&
          perServing.some((value) => value !== undefined))
      );
      const [calories, proteinGrams, carbsGrams, fatsGrams] =
        useServing ? perServing : per100;

      return {
        found: true,
        barcode: code,
        source: 'OPEN_FOOD_FACTS',
        itemName: payload.product.product_name?.trim() || `Packaged Item (${code})`,
        brand: payload.product.brands?.trim() || null,
        servingDescription: useServing ? serving : '100 g',
        calories,
        proteinGrams,
        carbsGrams,
        fatsGrams,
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
  }): Promise<NutritionScanResult> {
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
    if (
      strippedBase64.length < 32 ||
      strippedBase64.length > 6_000_000 ||
      strippedBase64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(strippedBase64)
    ) {
      throw new BadRequestException('Image payload must be a valid base64 image under ~4.5 MB.');
    }
    const bytes = Buffer.from(strippedBase64, 'base64');
    const validImage = bytes.length <= 4_500_000 && (
      (cleanMime === 'image/jpeg' &&
        bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) &&
        bytes.subarray(-2).equals(Buffer.from([0xff, 0xd9]))) ||
      (cleanMime === 'image/png' &&
        bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
        bytes.toString('ascii', 12, 16) === 'IHDR' &&
        bytes.toString('ascii', bytes.length - 8, bytes.length - 4) === 'IEND') ||
      (cleanMime === 'image/webp' &&
        bytes.toString('ascii', 0, 4) === 'RIFF' &&
        bytes.toString('ascii', 8, 12) === 'WEBP' &&
        bytes.readUInt32LE(4) + 8 === bytes.length)
    );
    if (!validImage) {
      throw new BadRequestException('The file does not match its declared image format.');
    }

    if (params.userId) {
      this.enforceDailyAiQuota(params.userId);
    }

    const instruction =
      params.mode === 'LABEL'
        ? 'Read the values as printed on this nutrition label. Do not guess missing or illegible values or mix per-serving and per-100g figures. If there is no readable label, return a null itemName.'
        : 'Estimate the nutrition of the photographed portion with honest uncertainty.';
    const values = await this.requestScan(apiKey, [
      { text: `${instruction}\n${SCAN_FIELDS}\nUser hint: ${params.hint?.trim().slice(0, 140) ?? ''}` },
      { inlineData: { mimeType: cleanMime, data: strippedBase64 } },
    ]);

    return {
      ...values,
      provider: 'GEMINI_VISION',
      mode: params.mode,
    };
  }

  async estimateTextMeal(params: {
    userId: string;
    description: string;
    hint?: string;
  }): Promise<NutritionScanResult> {
    const description = params.description.trim();
    if (description.length < 3 || description.length > 500) {
      throw new BadRequestException(
        'Meal description must be between 3 and 500 characters.',
      );
    }

    const apiKey = this.getGeminiApiKey();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'Server-side Gemini is not configured on this environment (GEMINI_API_KEY missing). Please enter nutrition values manually.',
      );
    }

    this.enforceDailyAiQuota(params.userId);

    const hint = params.hint?.trim().slice(0, 140);
    const promptText = [
      'Estimate the nutrition of this described meal with honest uncertainty.',
      'Use typical Indian portion sizes when quantities are unspecified and explain your assumptions.',
      SCAN_FIELDS,
      `Meal description: ${description}`,
      hint ? `Additional hint: ${hint}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const values = await this.requestScan(apiKey, [{ text: promptText }]);
    return { ...values, provider: 'GEMINI', mode: 'TEXT' };
  }

  private async requestScan(
    apiKey: string,
    parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
  ): Promise<NutritionScanValues> {
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let parsed: Record<string, unknown> | null;
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.1,
            },
          }),
        },
      );
      if (!response.ok) throw new Error(`Gemini HTTP ${response.status}`);
      const body = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawJson = body.candidates?.[0]?.content?.parts?.[0]?.text;
      parsed = rawJson ? JSON.parse(rawJson) as Record<string, unknown> | null : null;
    } catch {
      throw new ServiceUnavailableException(
        'Gemini could not return nutrition values. Try again or enter values manually.',
      );
    } finally {
      clearTimeout(timeout);
    }

    const text = (value: unknown, max: number) =>
      typeof value === 'string' ? value.trim().slice(0, max) : '';
    const number = (value: unknown, max: number) =>
      typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
        ? Math.round(value)
        : null;
    const itemName = text(parsed?.itemName, 160);
    const servingDescription = text(parsed?.servingDescription, 120);
    const calories = number(parsed?.calories, 20000);
    const proteinGrams = number(parsed?.proteinGrams, 2000);
    const carbsGrams = number(parsed?.carbsGrams, 2000);
    const fatsGrams = number(parsed?.fatsGrams, 2000);
    const confidence = text(parsed?.confidence, 8).toUpperCase();
    if (!itemName || !servingDescription ||
        [calories, proteinGrams, carbsGrams, fatsGrams].every((value) => value === null)) {
      throw new BadRequestException(
        'Could not identify the food, portion, or nutrition values. Try a clearer input or enter values manually.',
      );
    }

    return {
      itemName,
      servingDescription,
      calories,
      proteinGrams,
      carbsGrams,
      fatsGrams,
      confidence: confidence === 'LOW' || confidence === 'MEDIUM' || confidence === 'HIGH'
        ? confidence : null,
      notes: text(parsed?.notes, 260),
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
