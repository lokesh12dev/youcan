import * as crypto from 'crypto';
import { BadRequestException } from '@nestjs/common';
import { CrmInboundChannel, PreferredContactChannel } from '@prisma/client';
import { escapeCsvCell, normalizePhoneDigits } from '../finance/finance.helpers';

export { escapeCsvCell, normalizePhoneDigits };

export interface NormalizedPhoneResult {
  displayPhone: string | null;
  normalizedDigits: string | null;
  normalizedE164: string | null;
}

/**
 * Normalizes user-entered phone strings while preserving display format.
 * Uses conservative E.164 rules (defaults 10-digit Indian mobile numbers to +91,
 * keeps explicit international +CC numbers intact).
 */
export function normalizePhoneBundle(raw?: string | null): NormalizedPhoneResult {
  const trimmed = raw?.trim() || '';
  if (!trimmed) {
    return { displayPhone: null, normalizedDigits: null, normalizedE164: null };
  }
  const hasPlus = trimmed.startsWith('+');
  const digitsOnly = trimmed.replace(/[^\d]/g, '');
  if (!digitsOnly || digitsOnly.length < 7) {
    return {
      displayPhone: trimmed,
      normalizedDigits: digitsOnly || null,
      normalizedE164: null,
    };
  }
  const normalizedDigits = normalizePhoneDigits(digitsOnly);
  let normalizedE164: string;
  if (hasPlus) {
    normalizedE164 = `+${digitsOnly}`;
  } else if (digitsOnly.length === 10 && /^[6-9]/.test(digitsOnly)) {
    normalizedE164 = `+91${digitsOnly}`;
  } else if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
    normalizedE164 = `+${digitsOnly}`;
  } else if (digitsOnly.length === 11 && digitsOnly.startsWith('0')) {
    normalizedE164 = `+91${digitsOnly.slice(1)}`;
  } else {
    normalizedE164 = `+${digitsOnly}`;
  }
  return {
    displayPhone: trimmed,
    normalizedDigits,
    normalizedE164,
  };
}

/**
 * Conservative email normalization: trims and lowercases only.
 * Never strips '+' aliases or dots so provider-significant addresses stay distinct.
 */
export function normalizeEmailConservative(raw?: string | null): string | null {
  const trimmed = raw?.trim().toLowerCase() || '';
  if (!trimmed || !trimmed.includes('@')) return null;
  return trimmed;
}

export interface ParsedChannelSender {
  senderRawId: string;
  normalizedPhone: string | null;
  normalizedE164: string | null;
  senderLid: string | null;
  instagramHandle: string | null;
  preferredChannel: PreferredContactChannel;
  isGroup: boolean;
  chatKind: 'DIRECT' | 'GROUP' | 'LID' | 'BROADCAST' | 'INSTAGRAM' | 'OTHER';
}

/**
 * Maps OpenWA v0.34.0 neutral JIDs (<phone>@c.us, <phone>@s.whatsapp.net, <lid>@lid, <id>@g.us)
 * and Instagram sender handles/IDs without fabricating missing phone numbers from LIDs or groups.
 */
export function parseChannelSenderIdentity(
  channel: CrmInboundChannel | 'WHATSAPP_OPENWA' | 'WHATSAPP' | 'INSTAGRAM_META',
  senderRawId: string,
): ParsedChannelSender {
  const raw = senderRawId.trim();
  const lower = raw.toLowerCase();
  if (channel === 'WHATSAPP_MOCK' || channel === 'WHATSAPP_OPENWA' || channel === 'WHATSAPP') {
    if (lower.endsWith('@lid')) {
      return {
        senderRawId: raw,
        normalizedPhone: null,
        normalizedE164: null,
        senderLid: raw,
        instagramHandle: null,
        preferredChannel: 'WHATSAPP',
        isGroup: false,
        chatKind: 'LID',
      };
    }
    if (lower.endsWith('@g.us')) {
      return {
        senderRawId: raw,
        normalizedPhone: null,
        normalizedE164: null,
        senderLid: null,
        instagramHandle: null,
        preferredChannel: 'WHATSAPP',
        isGroup: true,
        chatKind: 'GROUP',
      };
    }
    if (lower.endsWith('@newsletter') || lower.endsWith('@broadcast')) {
      return {
        senderRawId: raw,
        normalizedPhone: null,
        normalizedE164: null,
        senderLid: null,
        instagramHandle: null,
        preferredChannel: 'WHATSAPP',
        isGroup: false,
        chatKind: 'BROADCAST',
      };
    }
    const stripped = raw.replace(/@(c\.us|s\.whatsapp\.net)$/i, '').split(':')[0];
    const phone = normalizePhoneBundle(stripped.startsWith('+') ? stripped : `+${stripped}`);
    return {
      senderRawId: raw,
      normalizedPhone: phone.normalizedDigits,
      normalizedE164: phone.normalizedE164,
      senderLid: null,
      instagramHandle: null,
      preferredChannel: 'WHATSAPP',
      isGroup: false,
      chatKind: 'DIRECT',
    };
  }

  if (channel === 'INSTAGRAM_MOCK' || channel === 'INSTAGRAM_META') {
    return {
      senderRawId: raw,
      normalizedPhone: null,
      normalizedE164: null,
      senderLid: null,
      instagramHandle: raw.replace(/^@/, '').toLowerCase(),
      preferredChannel: 'NONE',
      isGroup: false,
      chatKind: 'INSTAGRAM',
    };
  }

  return {
    senderRawId: raw,
    normalizedPhone: null,
    normalizedE164: null,
    senderLid: null,
    instagramHandle: null,
    preferredChannel: 'NONE',
    isGroup: false,
    chatKind: 'OTHER',
  };
}

/**
 * Treats external chat/form messages strictly as untrusted data: removes control bytes,
 * normalizes whitespace, and prevents downstream prompt-directive confusion.
 */
export function sanitizeUntrustedText(raw: string | null | undefined, maxLen = 2000): string {
  const clean = (raw ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length > maxLen) {
    return clean.slice(0, maxLen);
  }
  return clean;
}

export interface WeeklyHoursEntry {
  start: string; // HH:mm
  end: string;   // HH:mm
  closed?: boolean;
}

const DEFAULT_WEEKLY_HOURS: Record<number, WeeklyHoursEntry> = {
  0: { start: '07:00', end: '13:00' }, // Sun
  1: { start: '06:00', end: '22:00' },
  2: { start: '06:00', end: '22:00' },
  3: { start: '06:00', end: '22:00' },
  4: { start: '06:00', end: '22:00' },
  5: { start: '06:00', end: '22:00' },
  6: { start: '06:00', end: '22:00' },
};

function parseHm(hm: string): number {
  const [h, m] = hm.split(':').map((v) => Number(v));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

/**
 * Computes SLA deadline advancing only across open business minutes (respecting holidays & weekend windows)
 * in simplified IST (+05:30) or UTC fallback without external heavy timezone libs.
 */
export function computeSlaDeadline(
  startAt: Date,
  businessMinutes: number,
  options?: {
    weeklyHoursJson?: string | null;
    holidaysJson?: string | null;
    timezone?: string | null;
  },
): Date {
  if (businessMinutes <= 0) return new Date(startAt.getTime());

  let schedule = DEFAULT_WEEKLY_HOURS;
  if (options?.weeklyHoursJson) {
    try {
      const parsed = JSON.parse(options.weeklyHoursJson) as Record<string, WeeklyHoursEntry>;
      const mapped: Record<number, WeeklyHoursEntry> = {};
      for (const [k, v] of Object.entries(parsed)) {
        const num = Number(k);
        if (Number.isInteger(num) && num >= 0 && num <= 6 && v?.start && v?.end) {
          mapped[num] = v;
        }
      }
      if (Object.keys(mapped).length > 0) schedule = { ...DEFAULT_WEEKLY_HOURS, ...mapped };
    } catch {
      // Fallback to default schedule
    }
  }

  const holidaySet = new Set<string>();
  if (options?.holidaysJson) {
    try {
      const arr = JSON.parse(options.holidaysJson) as string[];
      if (Array.isArray(arr)) {
        for (const h of arr) holidaySet.add(String(h));
      }
    } catch {
      // Ignore invalid holiday JSON
    }
  }

  // Default offset +330 mins for Asia/Kolkata when configured; 0 for UTC
  const offsetMins = options?.timezone === 'UTC' ? 0 : 330;
  let localMs = startAt.getTime() + offsetMins * 60000;
  let remaining = businessMinutes;

  for (let guard = 0; guard < 45 && remaining > 0; guard++) {
    const localDate = new Date(localMs);
    const isoDay = localDate.toISOString().slice(0, 10);
    const dow = localDate.getUTCDay();
    const win = schedule[dow];
    const minuteOfDay = localDate.getUTCHours() * 60 + localDate.getUTCMinutes();

    if (holidaySet.has(isoDay) || !win || win.closed) {
      // Jump to next calendar day 00:00 local
      const nextDay = Date.UTC(
        localDate.getUTCFullYear(),
        localDate.getUTCMonth(),
        localDate.getUTCDate() + 1,
        0,
        0,
      );
      localMs = nextDay;
      continue;
    }

    const startMin = parseHm(win.start);
    const endMin = parseHm(win.end);
    if (endMin <= startMin || minuteOfDay >= endMin) {
      const nextDay = Date.UTC(
        localDate.getUTCFullYear(),
        localDate.getUTCMonth(),
        localDate.getUTCDate() + 1,
        0,
        0,
      );
      localMs = nextDay;
      continue;
    }

    const activeStart = Math.max(minuteOfDay, startMin);
    const availToday = endMin - activeStart;
    if (availToday >= remaining) {
      const targetMin = activeStart + remaining;
      const dayMidnight = Date.UTC(
        localDate.getUTCFullYear(),
        localDate.getUTCMonth(),
        localDate.getUTCDate(),
        0,
        0,
      );
      localMs = dayMidnight + targetMin * 60000;
      remaining = 0;
    } else {
      remaining -= availToday;
      const nextDay = Date.UTC(
        localDate.getUTCFullYear(),
        localDate.getUTCMonth(),
        localDate.getUTCDate() + 1,
        0,
        0,
      );
      localMs = nextDay;
    }
  }

  return new Date(localMs - offsetMins * 60000);
}

export function sha256Hex(raw: string | Buffer): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function parseStrictPositiveDateRange(
  fromIso?: string,
  toIso?: string,
): { fromDate?: Date; toDate?: Date } {
  let fromDate: Date | undefined;
  let toDate: Date | undefined;
  if (fromIso) {
    fromDate = new Date(`${fromIso}T00:00:00.000Z`);
    if (Number.isNaN(fromDate.getTime())) {
      throw new BadRequestException(`Invalid from date: ${fromIso}`);
    }
  }
  if (toIso) {
    toDate = new Date(`${toIso}T23:59:59.999Z`);
    if (Number.isNaN(toDate.getTime())) {
      throw new BadRequestException(`Invalid to date: ${toIso}`);
    }
  }
  if (fromDate && toDate && fromDate > toDate) {
    throw new BadRequestException('from date cannot be after to date.');
  }
  return { fromDate, toDate };
}
