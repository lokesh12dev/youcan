import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { resolveEffectiveBranchFilter } from '../finance/finance.helpers';
import {
  CreateKnowledgeEntryDto,
  CreateSupportTicketDto,
  SuggestReplyDto,
  UpdateSupportTicketDto,
} from './communication.dto';

function formatInr(paise: bigint): string {
  const whole = Number(paise) / 100;
  return `₹${whole.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function tokenizeQuery(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

@Injectable()
export class CommunicationWacrmService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: OwnerAuditService,
  ) {}

  // ---------- 1. GROUNDED ORG KNOWLEDGE BASE & SUGGESTED REPLY ----------

  async listKnowledgeEntries(
    organizationId: string,
    branchId?: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, branchId, true)
      : branchId;
    const entries = await this.prisma.orgKnowledgeEntry.findMany({
      where: {
        organizationId,
        ...(effBranch
          ? { OR: [{ branchId: effBranch }, { branchId: null }] }
          : {}),
      },
      orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }],
    });
    return { entries };
  }

  async upsertKnowledgeEntry(
    organizationId: string,
    actorUserId: string,
    dto: CreateKnowledgeEntryDto,
  ) {
    const cleanKeywords = (dto.keywords ?? [])
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 20);
    const data = {
      organizationId,
      branchId: dto.branchId?.trim() || null,
      category: dto.category?.trim().toUpperCase() || 'FAQ',
      title: dto.title.trim(),
      contentText: dto.contentText.trim(),
      keywordsJson: JSON.stringify(cleanKeywords),
      isActive: dto.isActive ?? true,
      updatedByUserId: actorUserId,
    };

    const entry = dto.entryId
      ? await this.prisma.orgKnowledgeEntry.updateMany({
          where: { id: dto.entryId, organizationId },
          data: {
            branchId: data.branchId,
            category: data.category,
            title: data.title,
            contentText: data.contentText,
            keywordsJson: data.keywordsJson,
            isActive: data.isActive,
            updatedByUserId: actorUserId,
          },
        }).then(async (r) => {
          if (r.count === 0) throw new NotFoundException('Knowledge entry not found.');
          return this.prisma.orgKnowledgeEntry.findUniqueOrThrow({ where: { id: dto.entryId } });
        })
      : await this.prisma.orgKnowledgeEntry.create({ data });

    await this.auditService.record({
      organizationId,
      branchId: entry.branchId ?? undefined,
      actorUserId,
      action: 'COMM_KNOWLEDGE_ENTRY_SAVED',
      resourceType: 'ORG_KNOWLEDGE_ENTRY',
      resourceId: entry.id,
      metadata: { category: entry.category, title: entry.title },
    });
    return { entry };
  }

  async deleteKnowledgeEntry(
    organizationId: string,
    actorUserId: string,
    entryId: string,
  ) {
    const existing = await this.prisma.orgKnowledgeEntry.findFirst({
      where: { id: entryId, organizationId },
    });
    if (!existing) throw new NotFoundException('Knowledge entry not found.');
    await this.prisma.orgKnowledgeEntry.delete({ where: { id: entryId } });
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_KNOWLEDGE_ENTRY_DELETED',
      resourceType: 'ORG_KNOWLEDGE_ENTRY',
      resourceId: entryId,
    });
    return { deleted: true, entryId };
  }

  async suggestGroundedReply(
    organizationId: string,
    conversationId: string,
    dto: SuggestReplyDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const conv = await this.prisma.businessConversation.findFirst({
      where: { id: conversationId, organizationId },
      include: {
        branch: { select: { id: true, name: true, city: true, address: true } },
        contact: { select: { id: true, fullName: true } },
        messages: {
          where: { isInternalNote: false },
          orderBy: { occurredAt: 'desc' },
          take: 6,
        },
      },
    });
    if (!conv) throw new NotFoundException('Conversation not found.');
    if (ownerCtx && !ownerCtx.hasAllBranchAccess && conv.branchId) {
      resolveEffectiveBranchFilter(ownerCtx, conv.branchId, false);
    }

    const latestInbound = conv.messages.find((m) => m.direction === 'INBOUND');
    const queryText = (dto.promptHint?.trim() || latestInbound?.bodyText || conv.title || '').trim();
    const tokens = new Set(tokenizeQuery(queryText));

    const [kbEntries, activePlans, org] = await Promise.all([
      this.prisma.orgKnowledgeEntry.findMany({
        where: {
          organizationId,
          isActive: true,
          ...(conv.branchId ? { OR: [{ branchId: conv.branchId }, { branchId: null }] } : {}),
        },
      }),
      this.prisma.membershipPlan.findMany({
        where: {
          organizationId,
          isActive: true,
          ...(conv.branchId ? { OR: [{ branchId: conv.branchId }, { branchId: null }] } : {}),
        },
        orderBy: { pricePaise: 'asc' },
        take: 6,
      }),
      this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: { name: true },
      }),
    ]);

    const scoredKb = kbEntries
      .map((entry) => {
        let kwList: string[] = [];
        try {
          const raw = JSON.parse(entry.keywordsJson || '[]');
          if (Array.isArray(raw)) kwList = raw.map((x) => String(x).toLowerCase());
        } catch {
          kwList = [];
        }
        const haystack = new Set([
          ...tokenizeQuery(entry.title),
          ...tokenizeQuery(entry.contentText),
          ...tokenizeQuery(entry.category),
          ...kwList,
        ]);
        let score = 0;
        for (const t of tokens) {
          if (haystack.has(t)) score += 2;
        }
        if (entry.branchId && entry.branchId === conv.branchId) score += 1;
        return { entry, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const pricingIntent = [
      'price', 'pricing', 'fee', 'fees', 'cost', 'plan', 'plans', 'membership', 'join', 'month', 'pt', 'rate',
    ].some((w) => tokens.has(w) || queryText.toLowerCase().includes(w));

    const locationIntent = [
      'address', 'location', 'where', 'branch', 'visit', 'timing', 'open', 'hours', 'trial',
    ].some((w) => tokens.has(w) || queryText.toLowerCase().includes(w));

    const groundedSources: Array<{ type: 'KB' | 'PLAN' | 'BRANCH'; title: string; snippet: string }> = [];
    const lines: string[] = [];
    const recipientName = conv.contact?.fullName || conv.title || 'there';
    const orgLabel = org?.name || 'FORGE Fitness';
    const branchLabel = conv.branch?.name ? `${orgLabel} (${conv.branch.name})` : orgLabel;

    lines.push(`Hi ${recipientName}, thank you for contacting ${branchLabel}.`);

    for (const { entry } of scoredKb) {
      groundedSources.push({
        type: 'KB',
        title: `[${entry.category}] ${entry.title}`,
        snippet: entry.contentText.slice(0, 140),
      });
      lines.push(entry.contentText);
    }

    if (pricingIntent && activePlans.length > 0) {
      const planSummary = activePlans
        .slice(0, 4)
        .map((p) => `${p.name} (${p.durationDays}d): ${formatInr(p.pricePaise)}`)
        .join(' | ');
      groundedSources.push({
        type: 'PLAN',
        title: `Live Membership Plans (${activePlans.length})`,
        snippet: planSummary,
      });
      lines.push(`Current membership options: ${planSummary}.`);
    }

    if (locationIntent && conv.branch) {
      const addr = [conv.branch.address, conv.branch.city].filter(Boolean).join(', ');
      if (addr) {
        groundedSources.push({
          type: 'BRANCH',
          title: conv.branch.name,
          snippet: addr,
        });
        lines.push(`Studio address: ${addr}.`);
      }
    }

    if (groundedSources.length === 0) {
      lines.push(
        'A team member is reviewing your message and can share verified branch timings, trial availability, or membership plans right away. Let us know what goal or branch suits you best!',
      );
    }

    return {
      draftText: lines.join('\n\n'),
      groundedSources,
      isStrictlyGrounded: groundedSources.length > 0,
      analyzedQuery: queryText,
    };
  }

  // ---------- 2. SUPPORT TICKET WORKFLOWS ----------

  async listSupportTickets(
    organizationId: string,
    filters: { status?: string; conversationId?: string; contactId?: string },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, undefined, true)
      : undefined;
    const tickets = await this.prisma.supportTicket.findMany({
      where: {
        organizationId,
        ...(effBranch ? { OR: [{ branchId: effBranch }, { branchId: null }] } : {}),
        ...(filters.status ? { status: filters.status.toUpperCase() } : {}),
        ...(filters.conversationId ? { conversationId: filters.conversationId } : {}),
        ...(filters.contactId ? { contactId: filters.contactId } : {}),
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });
    return { tickets };
  }

  async createSupportTicket(
    organizationId: string,
    actorUserId: string,
    dto: CreateSupportTicketDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    let branchId = dto.branchId?.trim() || null;
    let contactId = dto.contactId?.trim() || null;
    let customerId = dto.customerId?.trim() || null;
    if (dto.conversationId) {
      const conv = await this.prisma.businessConversation.findFirst({
        where: { id: dto.conversationId, organizationId },
      });
      if (!conv) throw new NotFoundException('Conversation not found.');
      branchId = branchId || conv.branchId;
      contactId = contactId || conv.contactId;
      customerId = customerId || conv.customerId;
    }
    if (ownerCtx && !ownerCtx.hasAllBranchAccess && branchId) {
      resolveEffectiveBranchFilter(ownerCtx, branchId, false);
    }

    const count = await this.prisma.supportTicket.count({ where: { organizationId } });
    const ticketNumber = `TKT-${1001 + count}`;
    const priority = (dto.priority || 'MEDIUM').toUpperCase();
    const slaHours = priority === 'URGENT' ? 2 : priority === 'HIGH' ? 6 : 24;
    const slaDueAt = new Date(Date.now() + slaHours * 3600_000);

    const ticket = await this.prisma.supportTicket.create({
      data: {
        organizationId,
        branchId,
        ticketNumber,
        conversationId: dto.conversationId || null,
        contactId,
        customerId,
        subject: dto.subject.trim(),
        category: (dto.category || 'GENERAL').toUpperCase(),
        priority,
        status: 'OPEN',
        assignedToUserId: dto.assignedToUserId || null,
        createdByUserId: actorUserId,
        slaDueAt,
      },
    });

    await this.auditService.record({
      organizationId,
      branchId: branchId ?? undefined,
      actorUserId,
      action: 'SUPPORT_TICKET_CREATED',
      resourceType: 'SUPPORT_TICKET',
      resourceId: ticket.id,
      metadata: { ticketNumber, priority, category: ticket.category },
    });
    return { ticket };
  }

  async updateSupportTicket(
    organizationId: string,
    actorUserId: string,
    ticketId: string,
    dto: UpdateSupportTicketDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const existing = await this.prisma.supportTicket.findFirst({
      where: { id: ticketId, organizationId },
    });
    if (!existing) throw new NotFoundException('Support ticket not found.');
    if (ownerCtx && !ownerCtx.hasAllBranchAccess && existing.branchId) {
      resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
    }

    const nextStatus = dto.status ? dto.status.toUpperCase() : existing.status;
    if (!['OPEN', 'IN_PROGRESS', 'WAITING_MEMBER', 'RESOLVED', 'CLOSED'].includes(nextStatus)) {
      throw new BadRequestException('Invalid ticket status.');
    }

    const resolvedAt =
      nextStatus === 'RESOLVED' || nextStatus === 'CLOSED'
        ? existing.resolvedAt || new Date()
        : null;

    const ticket = await this.prisma.supportTicket.update({
      where: { id: ticketId },
      data: {
        status: nextStatus,
        ...(dto.priority ? { priority: dto.priority.toUpperCase() } : {}),
        ...(dto.assignedToUserId !== undefined
          ? { assignedToUserId: dto.assignedToUserId || null }
          : {}),
        ...(dto.resolutionNote !== undefined
          ? { resolutionNote: dto.resolutionNote.trim() || null }
          : {}),
        resolvedAt,
      },
    });

    await this.auditService.record({
      organizationId,
      branchId: ticket.branchId ?? undefined,
      actorUserId,
      action: 'SUPPORT_TICKET_UPDATED',
      resourceType: 'SUPPORT_TICKET',
      resourceId: ticket.id,
      metadata: { status: ticket.status, priority: ticket.priority },
    });
    return { ticket };
  }
}
