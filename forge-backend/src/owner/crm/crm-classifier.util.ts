import { sanitizeUntrustedText } from './crm.helpers';

export interface DeterministicRuleInput {
  code: string;
  name: string;
  languageHint: string;
  intentCategory: string;
  patterns: string[];
  suggestedTags: string[];
  suggestedAction: string | null;
  ruleStrengthPct: number;
  priorityOrder: number;
  version: string;
}

export interface DeterministicClassificationOutput {
  detectedIntent: string;
  secondaryIntent: string | null;
  ruleStrengthLabel: 'HIGH_RULE_MATCH' | 'MEDIUM_RULE_MATCH' | 'LOW_CONFIDENCE';
  confidenceScore: number;
  matchedRuleCode: string | null;
  matchedPatterns: string[];
  suggestedTags: string[];
  suggestedAction: string | null;
  suggestedStageCode: string | null;
  reviewRequired: boolean;
  classifierVersion: string;
  providerKind: 'DETERMINISTIC';
  normalizedInput: string;
  optOutSignal: boolean;
}

const STAGE_HINT_BY_INTENT: Record<string, string> = {
  TRIAL_REQUEST: 'TRIAL_BOOKED',
  PERSONAL_TRAINING: 'INTERESTED',
  MEMBERSHIP_PRICING: 'INTERESTED',
  OPENING_HOURS: 'CONTACTED',
  LOCATION: 'CONTACTED',
  RENEWAL: 'QUALIFIED',
  GROUP_CLASS: 'INTERESTED',
  CANCELLATION: 'LOST',
  PAYMENT: 'PAYMENT_PENDING',
};

const OPT_OUT_PATTERNS = [
  'stop messages',
  'stop messaging',
  'unsubscribe',
  'opt out',
  'opt-out',
  'do not disturb',
  'do not message',
  'dont message',
  "don't message",
];

// Supplemental multi-script & colloquial EN/TA/HI/Tanglish keywords (case-insensitive)
const SUPPLEMENTAL_INTENT_KEYWORDS: Array<{
  intentCategory: string;
  code: string;
  keywords: string[];
  suggestedTags: string[];
  suggestedAction: string;
  baseScore: number;
}> = [
  {
    intentCategory: 'MEMBERSHIP_PRICING',
    code: 'R_PRICING_SUPP',
    keywords: [
      'membership',
      'month plan',
      '3 month',
      'three month',
      '6 month',
      'annual plan',
      'quarterly',
      'monthly',
      'joining fee',
      'package rate',
      'kitna paisa',
      'fees kitni',
      'mahina',
      'masam',
      'கட்டணம்',
      'எவ்வளவு',
      'மெம்பர்ஷிப்',
      'फीस',
      'कितना',
      'कितने',
      'मेंबरशिप',
    ],
    suggestedTags: ['WARM_LEAD'],
    suggestedAction: 'Share approved plan tariff quote & invite for trial',
    baseScore: 86,
  },
  {
    intentCategory: 'PERSONAL_TRAINING',
    code: 'R_PT_SUPP',
    keywords: [
      'personal trainer',
      'personal training',
      'pt coach',
      'female trainer',
      'coach चाहिए',
      'ट्रेनर',
      'தனிப்பயிற்சி',
    ],
    suggestedTags: ['PERSONAL_TRAINING', 'HOT_LEAD'],
    suggestedAction: 'Assign PT consultation or coach availability slot',
    baseScore: 88,
  },
  {
    intentCategory: 'TRIAL_REQUEST',
    code: 'R_TRIAL_SUPP',
    keywords: [
      'free trial',
      'book trial',
      'trial session',
      'trial workout',
      'ட்ரையல்',
      'ट्रायल',
      'डेमो',
    ],
    suggestedTags: ['TRIAL_REQUESTED'],
    suggestedAction: 'Book trial slot & issue temporary visitor pass if eligible',
    baseScore: 88,
  },
  {
    intentCategory: 'OPENING_HOURS',
    code: 'R_HOURS_SUPP',
    keywords: ['open now', 'open today', 'time table', 'timing kya', 'நேரம்', 'समय'],
    suggestedTags: [],
    suggestedAction: 'Reply with verified branch opening schedule',
    baseScore: 82,
  },
  {
    intentCategory: 'LOCATION',
    code: 'R_LOC_SUPP',
    keywords: ['branch location', 'nearby branch', 'google map', 'முகவரி', 'लोकेशन', 'पता'],
    suggestedTags: [],
    suggestedAction: 'Send branch address & landmark',
    baseScore: 82,
  },
];

function containsPattern(haystack: string, pattern: string): boolean {
  const cleanPat = pattern.trim().toLowerCase();
  if (!cleanPat) return false;
  // Use simple token containment for short words like 'pt ' or multi-word phrases
  if (cleanPat.length <= 3 && !cleanPat.endsWith(' ')) {
    const escaped = cleanPat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|\\s)${escaped}(\\s|$|[?!.,])`, 'i').test(haystack);
  }
  return haystack.includes(cleanPat);
}

export function classifyTextAgainstRules(
  rawText: string,
  rules: DeterministicRuleInput[],
): DeterministicClassificationOutput {
  const cleanText = sanitizeUntrustedText(rawText, 2000);
  const lower = cleanText.toLowerCase();

  const optOutSignal = OPT_OUT_PATTERNS.some((p) => containsPattern(lower, p)) || lower === 'stop';

  const scoreByIntent = new Map<
    string,
    {
      score: number;
      ruleCode: string;
      priorityOrder: number;
      matchedPatterns: string[];
      suggestedTags: Set<string>;
      suggestedAction: string | null;
      version: string;
    }
  >();

  for (const rule of [...rules].sort((a, b) => a.priorityOrder - b.priorityOrder)) {
    const hits = rule.patterns.filter((p) => containsPattern(lower, p));
    if (hits.length === 0) continue;

    const score = Math.min(99, rule.ruleStrengthPct + (hits.length - 1) * 4);
    const prev = scoreByIntent.get(rule.intentCategory);
    if (!prev || score > prev.score) {
      scoreByIntent.set(rule.intentCategory, {
        score,
        ruleCode: rule.code,
        priorityOrder: rule.priorityOrder,
        matchedPatterns: hits,
        suggestedTags: new Set(rule.suggestedTags),
        suggestedAction: rule.suggestedAction,
        version: rule.version || 'det-v1',
      });
    }
  }

  for (const supp of SUPPLEMENTAL_INTENT_KEYWORDS) {
    const hits = supp.keywords.filter((p) => containsPattern(lower, p));
    if (hits.length === 0) continue;
    const score = Math.min(96, supp.baseScore + (hits.length - 1) * 4);
    const prev = scoreByIntent.get(supp.intentCategory);
    if (!prev) {
      scoreByIntent.set(supp.intentCategory, {
        score,
        ruleCode: supp.code,
        priorityOrder: 95,
        matchedPatterns: hits,
        suggestedTags: new Set(supp.suggestedTags),
        suggestedAction: supp.suggestedAction,
        version: 'det-v1',
      });
    } else {
      for (const h of hits) {
        if (!prev.matchedPatterns.includes(h)) prev.matchedPatterns.push(h);
      }
      prev.score = Math.min(99, Math.max(prev.score, score));
    }
  }

  const ranked = Array.from(scoreByIntent.entries()).sort((a, b) => {
    if (b[1].score !== a[1].score) return b[1].score - a[1].score;
    return a[1].priorityOrder - b[1].priorityOrder;
  });

  if (ranked.length === 0) {
    return {
      detectedIntent: optOutSignal ? 'CANCELLATION' : 'UNCLASSIFIED',
      secondaryIntent: null,
      ruleStrengthLabel: optOutSignal ? 'HIGH_RULE_MATCH' : 'LOW_CONFIDENCE',
      confidenceScore: optOutSignal ? 92 : 20,
      matchedRuleCode: optOutSignal ? 'R_OPT_OUT' : null,
      matchedPatterns: optOutSignal ? ['stop/opt-out'] : [],
      suggestedTags: optOutSignal ? ['FOLLOW_UP_REQUIRED'] : ['FOLLOW_UP_REQUIRED'],
      suggestedAction: optOutSignal
        ? 'Honor opt-out preference immediately & mark consent globalOptOut'
        : 'Staff manual review required (ambiguous or low-confidence enquiry)',
      suggestedStageCode: null,
      reviewRequired: !optOutSignal,
      classifierVersion: 'det-v1',
      providerKind: 'DETERMINISTIC',
      normalizedInput: cleanText,
      optOutSignal,
    };
  }

  const [primaryIntent, primary] = ranked[0];
  const secondaryIntent = ranked.length > 1 ? ranked[1][0] : null;
  const label: 'HIGH_RULE_MATCH' | 'MEDIUM_RULE_MATCH' | 'LOW_CONFIDENCE' =
    primary.score >= 82
      ? 'HIGH_RULE_MATCH'
      : primary.score >= 60
        ? 'MEDIUM_RULE_MATCH'
        : 'LOW_CONFIDENCE';

  return {
    detectedIntent: primaryIntent,
    secondaryIntent,
    ruleStrengthLabel: label,
    confidenceScore: primary.score,
    matchedRuleCode: primary.ruleCode,
    matchedPatterns: primary.matchedPatterns,
    suggestedTags: Array.from(primary.suggestedTags),
    suggestedAction: primary.suggestedAction,
    suggestedStageCode: STAGE_HINT_BY_INTENT[primaryIntent] ?? null,
    reviewRequired: label === 'LOW_CONFIDENCE',
    classifierVersion: primary.version,
    providerKind: 'DETERMINISTIC',
    normalizedInput: cleanText,
    optOutSignal,
  };
}
