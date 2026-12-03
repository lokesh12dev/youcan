import { classifyTextAgainstRules, DeterministicRuleInput } from './crm-classifier.util';
import {
  computeSlaDeadline,
  escapeCsvCell,
  normalizeEmailConservative,
  normalizePhoneBundle,
  parseChannelSenderIdentity,
  sanitizeUntrustedText,
} from './crm.helpers';

const SAMPLE_RULES: DeterministicRuleInput[] = [
  {
    code: 'R_TRIAL',
    name: 'Trial Request',
    languageHint: 'multi',
    intentCategory: 'TRIAL_REQUEST',
    patterns: ['trial', 'free trial', 'day pass', 'tour'],
    suggestedTags: ['TRIAL_REQUESTED'],
    suggestedAction: 'Book trial slot',
    ruleStrengthPct: 90,
    priorityOrder: 10,
    version: 'det-v1',
  },
  {
    code: 'R_PT',
    name: 'Personal Training',
    languageHint: 'multi',
    intentCategory: 'PERSONAL_TRAINING',
    patterns: ['personal trainer', 'personal training', 'pt ', 'coach'],
    suggestedTags: ['PERSONAL_TRAINING'],
    suggestedAction: 'Assign PT consultation',
    ruleStrengthPct: 90,
    priorityOrder: 20,
    version: 'det-v1',
  },
  {
    code: 'R_PRICING',
    name: 'Membership Pricing',
    languageHint: 'multi',
    intentCategory: 'MEMBERSHIP_PRICING',
    patterns: ['price', 'fees', 'cost', 'how much', 'three month', 'evlo', 'kitna'],
    suggestedTags: ['WARM_LEAD'],
    suggestedAction: 'Send plan quote',
    ruleStrengthPct: 88,
    priorityOrder: 30,
    version: 'det-v1',
  },
  {
    code: 'R_CANCEL',
    name: 'Cancellation / Opt-Out',
    languageHint: 'multi',
    intentCategory: 'CANCELLATION',
    patterns: ['cancel membership', 'opt out', 'unsubscribe', 'stop messages'],
    suggestedTags: ['FOLLOW_UP_REQUIRED'],
    suggestedAction: 'Honor opt-out',
    ruleStrengthPct: 92,
    priorityOrder: 5,
    version: 'det-v1',
  },
];

describe('CRM Phase 5 Helpers & Deterministic Classifier (Unit)', () => {
  it('normalizes phone inputs conservatively to 10-digit and E.164', () => {
    expect(normalizePhoneBundle('9840011122')).toEqual({
      displayPhone: '9840011122',
      normalizedDigits: '9840011122',
      normalizedE164: '+919840011122',
    });
    expect(normalizePhoneBundle('098400 11122')).toEqual({
      displayPhone: '098400 11122',
      normalizedDigits: '9840011122',
      normalizedE164: '+919840011122',
    });
    expect(normalizePhoneBundle('+1 415 555 0199')).toEqual({
      displayPhone: '+1 415 555 0199',
      normalizedDigits: '4155550199',
      normalizedE164: '+14155550199',
    });
    expect(normalizePhoneBundle('123')).toEqual({
      displayPhone: '123',
      normalizedDigits: '123',
      normalizedE164: null,
    });
  });

  it('normalizes email conservatively preserving dots and +aliases', () => {
    expect(normalizeEmailConservative('  Jane.Doe+gym@Example.COM  ')).toBe(
      'jane.doe+gym@example.com',
    );
    expect(normalizeEmailConservative('not-an-email')).toBeNull();
  });

  it('parses OpenWA c.us, @lid, and Instagram handles without fabricating missing phone numbers', () => {
    const waPhone = parseChannelSenderIdentity('WHATSAPP_MOCK', '919840011122@c.us');
    expect(waPhone.normalizedPhone).toBe('9840011122');
    expect(waPhone.normalizedE164).toBe('+919840011122');
    expect(waPhone.senderLid).toBeNull();

    const waLid = parseChannelSenderIdentity('WHATSAPP_MOCK', '748392019283@lid');
    expect(waLid.normalizedPhone).toBeNull();
    expect(waLid.normalizedE164).toBeNull();
    expect(waLid.senderLid).toBe('748392019283@lid');

    const ig = parseChannelSenderIdentity('INSTAGRAM_MOCK', '@Chennai_Athlete');
    expect(ig.normalizedPhone).toBeNull();
    expect(ig.instagramHandle).toBe('chennai_athlete');
  });

  it('sanitizes untrusted inbound text & escapes spreadsheet formula injection in CSV export', () => {
    expect(sanitizeUntrustedText("Hello\x00\x07   world\n\t!!!")).toBe('Hello world !!!');
    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell('-100')).toBe("'-100");
    expect(escapeCsvCell('Normal Member, Chennai')).toBe('"Normal Member, Chennai"');
  });

  it('classifies English, Tanglish, Hindi, opt-outs, and low-confidence gibberish deterministically', () => {
    const en = classifyTextAgainstRules(
      'Hi, how much for a three-month membership?',
      SAMPLE_RULES,
    );
    expect(en.detectedIntent).toBe('MEMBERSHIP_PRICING');
    expect(en.reviewRequired).toBe(false);
    expect(en.providerKind).toBe('DETERMINISTIC');

    const ta = classifyTextAgainstRules('Monthly fees evlo sir?', SAMPLE_RULES);
    expect(ta.detectedIntent).toBe('MEMBERSHIP_PRICING');

    const hi = classifyTextAgainstRules('Personal trainer ka kitna fees hoga?', SAMPLE_RULES);
    expect(['PERSONAL_TRAINING', 'MEMBERSHIP_PRICING']).toContain(hi.detectedIntent);

    const opt = classifyTextAgainstRules('Please STOP messages unsubscribe me', SAMPLE_RULES);
    expect(opt.optOutSignal).toBe(true);
    expect(opt.detectedIntent).toBe('CANCELLATION');

    const gib = classifyTextAgainstRules('zxcvbn qqqq 8899', SAMPLE_RULES);
    expect(gib.detectedIntent).toBe('UNCLASSIFIED');
    expect(gib.ruleStrengthLabel).toBe('LOW_CONFIDENCE');
    expect(gib.reviewRequired).toBe(true);
  });

  it('computes business-hours-aware SLA deadlines skipping closed hours and holidays', () => {
    const weekly = JSON.stringify({
      0: { start: '00:00', end: '00:00', closed: true },
      1: { start: '09:00', end: '18:00' },
      2: { start: '09:00', end: '18:00' },
      3: { start: '09:00', end: '18:00' },
      4: { start: '09:00', end: '18:00' },
      5: { start: '09:00', end: '18:00' },
      6: { start: '09:00', end: '18:00' },
    });
    // Start Saturday 17:30 UTC (with timezone UTC), 60 business mins -> skips Sunday closed -> Mon 09:30 UTC
    const startSat = new Date('2026-01-03T17:30:00.000Z'); // Saturday
    const deadline = computeSlaDeadline(startSat, 60, {
      weeklyHoursJson: weekly,
      holidaysJson: JSON.stringify(['2026-01-05']), // Monday holiday -> rolls to Tuesday 09:30 UTC!
      timezone: 'UTC',
    });
    expect(deadline.toISOString()).toBe('2026-01-06T09:30:00.000Z');
  });
});
