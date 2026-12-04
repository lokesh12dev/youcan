import { ServiceUnavailableException } from '@nestjs/common';

export function branchLocalDate(date: Date, timeZone: string) {
  try {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(date);
    return ['year', 'month', 'day'].map((kind) => parts.find((part) => part.type === kind)?.value).join('-');
  } catch {
    throw new ServiceUnavailableException('Configure a valid branch time zone.');
  }
}
