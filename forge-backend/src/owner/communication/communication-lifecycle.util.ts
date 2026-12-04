import { BusinessMessageState, Prisma } from '@prisma/client';

/**
 * Monotonic progression rank for message delivery evidence so delayed or out-of-order
 * webhooks can NEVER regress an already DELIVERED or READ message back to SENT.
 */
const MESSAGE_STATE_RANK: Record<BusinessMessageState, number> = {
  DRAFT: 0,
  PENDING_APPROVAL: 1,
  SCHEDULED: 2,
  QUEUED: 3,
  SENDING: 4,
  PROVIDER_ACCEPTED: 5,
  SENT: 6,
  DELIVERED: 7,
  READ: 8,
  FAILED: 5,
  CANCELLED: 9,
  SUPPRESSED: 9,
  UNKNOWN: 5,
};

export function canAdvanceMessageState(
  current: BusinessMessageState,
  next: BusinessMessageState,
): boolean {
  if (current === next) return false;
  // Terminal cancelled/suppressed messages stay terminal
  if (current === 'CANCELLED' || current === 'SUPPRESSED') return false;
  // Failed or Unknown can later be retried back to QUEUED/SENDING or reconciled to DELIVERED/READ
  if (
    (current === 'FAILED' || current === 'UNKNOWN') &&
    (next === 'QUEUED' ||
      next === 'SENDING' ||
      next === 'PROVIDER_ACCEPTED' ||
      next === 'SENT' ||
      next === 'DELIVERED' ||
      next === 'READ' ||
      next === 'CANCELLED')
  ) {
    return true;
  }
  if (next === 'FAILED' || next === 'UNKNOWN' || next === 'CANCELLED' || next === 'SUPPRESSED') {
    // Do not downgrade an already DELIVERED or READ message into UNKNOWN/FAILED
    return current !== 'DELIVERED' && current !== 'READ';
  }
  return (MESSAGE_STATE_RANK[next] ?? 0) > (MESSAGE_STATE_RANK[current] ?? 0);
}

/**
 * Atomically cancels any pending payment reminders / queued jobs for an invoice inside
 * the caller's settlement, credit note, or cancellation transaction.
 */
export async function cancelObsoleteSourceCommJobsTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  sourceDocumentType:
    | 'INVOICE'
    | 'INVOICE_REMINDER'
    | 'MEMBERSHIP_CONTRACT'
    | 'PT_APPOINTMENT'
    | 'CRM_TRIAL',
  sourceDocumentId: string,
  reason: string,
): Promise<number> {
  const docTypes =
    sourceDocumentType === 'INVOICE' || sourceDocumentType === 'INVOICE_REMINDER'
      ? ['INVOICE', 'INVOICE_REMINDER']
      : [sourceDocumentType];

  const result = await tx.outboundMessageJob.updateMany({
    where: {
      organizationId,
      sourceDocumentType: { in: docTypes },
      sourceDocumentId,
      status: { in: ['PENDING', 'LEASED'] },
    },
    data: {
      status: 'CANCELLED',
      suppressedReason: reason.slice(0, 240),
    },
  });

  if (sourceDocumentType === 'INVOICE' || sourceDocumentType === 'INVOICE_REMINDER') {
    const inv = await tx.invoice.findFirst({
      where: { id: sourceDocumentId, organizationId },
      select: { customerId: true },
    });
    if (inv) {
      await tx.reminderIntent.updateMany({
        where: {
          organizationId,
          customerId: inv.customerId,
          eventType: 'INVOICE_DUE',
          status: { in: ['PENDING_APPROVAL', 'QUEUED'] },
        },
        data: {
          status: 'CANCELLED',
          skipReason: reason.slice(0, 240),
        },
      });
    }
  } else if (sourceDocumentType === 'MEMBERSHIP_CONTRACT') {
    const contract = await tx.membershipContract.findFirst({
      where: { id: sourceDocumentId, organizationId },
      select: { customerId: true },
    });
    if (contract) {
      await tx.reminderIntent.updateMany({
        where: {
          organizationId,
          customerId: contract.customerId,
          eventType: { in: ['EXPIRY_SOON', 'FREEZE_ENDING'] },
          status: { in: ['PENDING_APPROVAL', 'QUEUED'] },
        },
        data: {
          status: 'CANCELLED',
          skipReason: reason.slice(0, 240),
        },
      });
    }
  } else if (sourceDocumentType === 'PT_APPOINTMENT') {
    const appt = await tx.trainingAppointment.findFirst({
      where: { id: sourceDocumentId, organizationId },
      select: { customerId: true },
    });
    if (appt) {
      await tx.reminderIntent.updateMany({
        where: {
          organizationId,
          customerId: appt.customerId,
          eventType: 'PT_APPOINTMENT',
          status: { in: ['PENDING_APPROVAL', 'QUEUED'] },
        },
        data: {
          status: 'CANCELLED',
          skipReason: reason.slice(0, 240),
        },
      });
    }
  }

  return result.count;
}

/**
 * Masks phone numbers except last 4 digits for UI display in Connection Center.
 */
export function maskPhoneNumber(raw?: string | null): string | null {
  const digits = (raw || '').replace(/[^\d]/g, '');
  if (!digits) return null;
  if (digits.length <= 4) return `****${digits}`;
  return `${digits.slice(0, 2)}****${digits.slice(-4)}`;
}
