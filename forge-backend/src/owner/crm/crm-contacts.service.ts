import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CrmContactMethodKind,
  CrmSourceCategory,
  PreferredContactChannel,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import {
  allocateOperationalNumberTx,
  resolveEffectiveBranchFilter,
  toMoney,
} from '../finance/finance.helpers';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { CrmPipelinesService } from './crm-pipelines.service';
import {
  AddCrmContactMethodDto,
  CreateCrmContactDto,
  ImportCrmCsvDto,
  LinkCrmContactRelationshipDto,
  MergeCrmEntitiesDto,
  UpdateCrmConsentDto,
  UpdateCrmContactDto,
} from './crm.dto';
import {
  escapeCsvCell,
  normalizeEmailConservative,
  normalizePhoneBundle,
  sanitizeUntrustedText,
  sha256Hex,
} from './crm.helpers';

export interface DuplicateCandidateSummary {
  entityType: 'CONTACT' | 'CUSTOMER' | 'LEAD';
  id: string;
  code: string;
  fullName: string;
  displayPhone: string | null;
  email: string | null;
  matchReason: 'MATCH_PHONE' | 'MATCH_EMAIL' | 'MATCH_CHANNEL_ID' | 'MATCH_NAME_FUZZY';
  confidence: 'HIGH' | 'MEDIUM';
  branchId?: string | null;
}

function parseRfc4180Csv(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const cleanText = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

@Injectable()
export class CrmContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly auditService: OwnerAuditService,
    private readonly pipelines: CrmPipelinesService,
  ) {}

  async findDuplicatesTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    input: {
      phone?: string | null;
      email?: string | null;
      fullName?: string | null;
      channelMethodKind?: CrmContactMethodKind;
      channelRawValue?: string | null;
      excludeContactId?: string;
    },
  ): Promise<{
    candidates: DuplicateCandidateSummary[];
    requiresHumanApproval: boolean;
    householdWarning: string | null;
  }> {
    const phone = normalizePhoneBundle(input.phone);
    const emailNorm = normalizeEmailConservative(input.email);
    const cleanName = input.fullName?.trim().toLowerCase() || '';

    const candidates: DuplicateCandidateSummary[] = [];
    const seen = new Set<string>();

    const pushCandidate = (cand: DuplicateCandidateSummary) => {
      const k = `${cand.entityType}:${cand.id}`;
      if (seen.has(k)) return;
      seen.add(k);
      candidates.push(cand);
    };

    if (phone.normalizedDigits || phone.normalizedE164) {
      const phoneFilters: Prisma.CrmContactWhereInput[] = [];
      if (phone.normalizedDigits) phoneFilters.push({ normalizedPhone: phone.normalizedDigits });
      if (phone.normalizedE164) phoneFilters.push({ normalizedE164: phone.normalizedE164 });

      const [contacts, customers] = await Promise.all([
        tx.crmContact.findMany({
          where: {
            organizationId,
            status: 'ACTIVE',
            ...(input.excludeContactId ? { id: { not: input.excludeContactId } } : {}),
            OR: phoneFilters,
          },
          select: {
            id: true,
            contactCode: true,
            fullName: true,
            displayPhone: true,
            email: true,
            branchId: true,
          },
          take: 15,
        }),
        tx.customer.findMany({
          where: {
            organizationId,
            ...(phone.normalizedDigits ? { normalizedPhone: phone.normalizedDigits } : {}),
          },
          select: {
            id: true,
            customerCode: true,
            fullName: true,
            phone: true,
            email: true,
            homeBranchId: true,
          },
          take: 15,
        }),
      ]);

      for (const c of contacts) {
        pushCandidate({
          entityType: 'CONTACT',
          id: c.id,
          code: c.contactCode,
          fullName: c.fullName,
          displayPhone: c.displayPhone,
          email: c.email,
          matchReason: 'MATCH_PHONE',
          confidence: 'HIGH',
          branchId: c.branchId,
        });
      }
      for (const cust of customers) {
        pushCandidate({
          entityType: 'CUSTOMER',
          id: cust.id,
          code: cust.customerCode,
          fullName: cust.fullName,
          displayPhone: cust.phone,
          email: cust.email,
          matchReason: 'MATCH_PHONE',
          confidence: 'HIGH',
          branchId: cust.homeBranchId,
        });
      }
    }

    if (emailNorm) {
      const [contactsByEmail, customersByEmail] = await Promise.all([
        tx.crmContact.findMany({
          where: {
            organizationId,
            status: 'ACTIVE',
            normalizedEmail: emailNorm,
            ...(input.excludeContactId ? { id: { not: input.excludeContactId } } : {}),
          },
          select: {
            id: true,
            contactCode: true,
            fullName: true,
            displayPhone: true,
            email: true,
            branchId: true,
          },
          take: 10,
        }),
        tx.customer.findMany({
          where: {
            organizationId,
            email: { equals: emailNorm, mode: 'insensitive' },
          },
          select: {
            id: true,
            customerCode: true,
            fullName: true,
            phone: true,
            email: true,
            homeBranchId: true,
          },
          take: 10,
        }),
      ]);

      for (const c of contactsByEmail) {
        pushCandidate({
          entityType: 'CONTACT',
          id: c.id,
          code: c.contactCode,
          fullName: c.fullName,
          displayPhone: c.displayPhone,
          email: c.email,
          matchReason: 'MATCH_EMAIL',
          confidence: 'HIGH',
          branchId: c.branchId,
        });
      }
      for (const cust of customersByEmail) {
        pushCandidate({
          entityType: 'CUSTOMER',
          id: cust.id,
          code: cust.customerCode,
          fullName: cust.fullName,
          displayPhone: cust.phone,
          email: cust.email,
          matchReason: 'MATCH_EMAIL',
          confidence: 'HIGH',
          branchId: cust.homeBranchId,
        });
      }
    }

    if (input.channelMethodKind && input.channelRawValue?.trim()) {
      const normChan = input.channelRawValue.trim().toLowerCase().replace(/^@/, '');
      const methods = await tx.crmContactMethod.findMany({
        where: {
          organizationId,
          kind: input.channelMethodKind,
          normalizedValue: normChan,
          contact: {
            status: 'ACTIVE',
            ...(input.excludeContactId ? { id: { not: input.excludeContactId } } : {}),
          },
        },
        include: {
          contact: {
            select: {
              id: true,
              contactCode: true,
              fullName: true,
              displayPhone: true,
              email: true,
              branchId: true,
            },
          },
        },
        take: 10,
      });
      for (const m of methods) {
        pushCandidate({
          entityType: 'CONTACT',
          id: m.contact.id,
          code: m.contact.contactCode,
          fullName: m.contact.fullName,
          displayPhone: m.contact.displayPhone,
          email: m.contact.email,
          matchReason: 'MATCH_CHANNEL_ID',
          confidence: 'HIGH',
          branchId: m.contact.branchId,
        });
      }
    }

    if (cleanName.length >= 4 && candidates.length === 0) {
      const fuzzyContacts = await tx.crmContact.findMany({
        where: {
          organizationId,
          status: 'ACTIVE',
          fullName: { contains: cleanName, mode: 'insensitive' },
          ...(input.excludeContactId ? { id: { not: input.excludeContactId } } : {}),
        },
        select: {
          id: true,
          contactCode: true,
          fullName: true,
          displayPhone: true,
          email: true,
          branchId: true,
        },
        take: 5,
      });
      for (const fc of fuzzyContacts) {
        pushCandidate({
          entityType: 'CONTACT',
          id: fc.id,
          code: fc.contactCode,
          fullName: fc.fullName,
          displayPhone: fc.displayPhone,
          email: fc.email,
          matchReason: 'MATCH_NAME_FUZZY',
          confidence: 'MEDIUM',
          branchId: fc.branchId,
        });
      }
    }

    const phoneMatches = candidates.filter((c) => c.matchReason === 'MATCH_PHONE');
    const distinctNames = new Set(candidates.map((c) => c.fullName.trim().toLowerCase()));
    const hasHouseholdDivergence =
      phoneMatches.length > 0 &&
      ((cleanName && !distinctNames.has(cleanName)) || distinctNames.size > 1);

    return {
      candidates,
      requiresHumanApproval: candidates.length > 0,
      householdWarning: hasHouseholdDivergence
        ? 'Matching phone number with differing name/profile: household/corporate numbers are never auto-merged. Review manually or link Relationship.'
        : null,
    };
  }

  async checkDuplicates(
    organizationId: string,
    query: { phone?: string; email?: string; fullName?: string },
  ) {
    return this.prisma.$transaction((tx) =>
      this.findDuplicatesTx(tx, organizationId, {
        phone: query.phone,
        email: query.email,
        fullName: query.fullName,
      }),
    );
  }

  async upsertContactMethodsTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    contactId: string,
    entries: Array<{
      kind: CrmContactMethodKind;
      rawValue: string;
      normalizedValue: string;
      isPrimary?: boolean;
      isVerified?: boolean;
    }>,
  ) {
    for (const entry of entries) {
      if (!entry.rawValue || !entry.normalizedValue) continue;
      await tx.crmContactMethod.upsert({
        where: {
          organizationId_kind_normalizedValue_contactId: {
            organizationId,
            kind: entry.kind,
            normalizedValue: entry.normalizedValue,
            contactId,
          },
        },
        create: {
          organizationId,
          contactId,
          kind: entry.kind,
          rawValue: entry.rawValue,
          normalizedValue: entry.normalizedValue,
          isPrimary: entry.isPrimary ?? false,
          isVerified: entry.isVerified ?? false,
        },
        update: {
          rawValue: entry.rawValue,
          ...(entry.isPrimary !== undefined ? { isPrimary: entry.isPrimary } : {}),
          ...(entry.isVerified !== undefined ? { isVerified: entry.isVerified } : {}),
        },
      });
    }
  }

  async createContact(
    organizationId: string,
    actorUserId: string,
    dto: CreateCrmContactDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx && dto.branchId
      ? resolveEffectiveBranchFilter(ownerCtx, dto.branchId, true)
      : dto.branchId;

    const { organization, legalEntity } = await this.setupService.resolveEntity(organizationId);
    const phone = normalizePhoneBundle(dto.phone);
    const emailNorm = normalizeEmailConservative(dto.email);

    const created = await this.prisma.$transaction(async (tx) => {
      if (effBranch) {
        const br = await tx.branch.findFirst({ where: { id: effBranch, organizationId } });
        if (!br) throw new NotFoundException('Branch not found.');
      }
      if (dto.customerId) {
        const cust = await tx.customer.findFirst({
          where: { id: dto.customerId, organizationId },
        });
        if (!cust) throw new NotFoundException('Linked customer not found.');
      }

      const dupScan = await this.findDuplicatesTx(tx, organizationId, {
        phone: dto.phone,
        email: dto.email,
        fullName: dto.fullName,
      });

      const contactCode = await allocateOperationalNumberTx(
        tx,
        organization.id,
        legalEntity.id,
        'CRM_CONTACT',
        'CON',
      );

      const contact = await tx.crmContact.create({
        data: {
          organizationId,
          branchId: effBranch ?? null,
          customerId: dto.customerId ?? null,
          contactCode,
          contactType: dto.contactType ?? 'INDIVIDUAL',
          fullName: sanitizeUntrustedText(dto.fullName, 120),
          displayPhone: phone.displayPhone,
          normalizedPhone: phone.normalizedDigits,
          normalizedE164: phone.normalizedE164,
          email: dto.email?.trim() || null,
          normalizedEmail: emailNorm,
          companyName: dto.companyName ? sanitizeUntrustedText(dto.companyName, 120) : null,
          preferredLanguage: dto.preferredLanguage?.trim() || null,
          preferredChannel: dto.preferredChannel ?? 'NONE',
          sourceChannelOrigin: dto.sourceChannelOrigin ?? null,
          notes: dto.notes ? sanitizeUntrustedText(dto.notes, 1000) : null,
          createdByUserId: actorUserId,
        },
      });

      const methodEntries: Array<{
        kind: CrmContactMethodKind;
        rawValue: string;
        normalizedValue: string;
        isPrimary?: boolean;
      }> = [];
      if (phone.normalizedDigits && phone.displayPhone) {
        methodEntries.push({
          kind: 'PHONE',
          rawValue: phone.displayPhone,
          normalizedValue: phone.normalizedE164 ?? phone.normalizedDigits,
          isPrimary: true,
        });
      }
      if (emailNorm && dto.email) {
        methodEntries.push({
          kind: 'EMAIL',
          rawValue: dto.email.trim(),
          normalizedValue: emailNorm,
          isPrimary: true,
        });
      }
      await this.upsertContactMethodsTx(tx, organizationId, contact.id, methodEntries);

      await this.createInitialConsentPreservingSuppressionTx(tx, {
        organizationId,
        contactId: contact.id,
        customerId: dto.customerId ?? null,
        normalizedPhone: phone.normalizedDigits,
        preferredChannel: dto.preferredChannel ?? 'NONE',
        consentSource: 'CONTACT_CREATE',
        actorUserId,
      });

      return { contact, duplicateScan: dupScan };
    });

    await this.auditService.record({
      organizationId,
      branchId: created.contact.branchId,
      actorUserId,
      action: 'CRM_CONTACT_CREATED',
      resourceType: 'CRM_CONTACT',
      resourceId: created.contact.id,
      metadata: {
        contactCode: created.contact.contactCode,
        duplicateCount: created.duplicateScan.candidates.length,
      },
    });

    return created;
  }

  async listContacts(
    organizationId: string,
    query: { branchId?: string; search?: string; status?: string; limit?: number },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, query.branchId, true)
      : query.branchId;

    const search = query.search?.trim();
    const take = Math.min(Math.max(Number(query.limit ?? 50), 1), 100);

    const contacts = await this.prisma.crmContact.findMany({
      where: {
        organizationId,
        status: query.status || 'ACTIVE',
        ...(effBranch
          ? { branchId: effBranch }
          : ownerCtx && !ownerCtx.hasAllBranchAccess
            ? { OR: [{ branchId: null }, { branchId: { in: ownerCtx.allowedBranchIds } }] }
            : {}),
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: 'insensitive' } },
                { contactCode: { contains: search, mode: 'insensitive' } },
                { displayPhone: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { companyName: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        customer: { select: { id: true, customerCode: true, status: true } },
        consents: { take: 1 },
        _count: { select: { leads: true, deals: true, quotations: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take,
    });

    return { contacts };
  }

  async getContact360(
    organizationId: string,
    contactId: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const contact = await this.prisma.crmContact.findFirst({
      where: { id: contactId, organizationId },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        customer: {
          include: {
            contracts: {
              include: { plan: { select: { name: true, code: true, planKind: true } } },
              orderBy: { createdAt: 'desc' },
              take: 10,
            },
            invoices: {
              select: {
                id: true,
                invoiceNumber: true,
                status: true,
                paymentStatus: true,
                issueDate: true,
                grandTotalPaise: true,
                outstandingPaise: true,
              },
              orderBy: { issueDate: 'desc' },
              take: 15,
            },
          },
        },
        methods: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
        relationshipsFrom: {
          include: {
            relatedContact: {
              select: { id: true, contactCode: true, fullName: true, displayPhone: true },
            },
          },
        },
        relationshipsTo: {
          include: {
            primaryContact: {
              select: { id: true, contactCode: true, fullName: true, displayPhone: true },
            },
          },
        },
        consents: { take: 1 },
        leads: {
          include: {
            currentStage: true,
            branch: { select: { id: true, code: true, name: true } },
            assignedTo: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        deals: {
          include: {
            currentStage: true,
            branch: { select: { id: true, code: true, name: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        quotations: {
          include: { lines: { orderBy: { lineOrder: 'asc' } } },
          orderBy: { createdAt: 'desc' },
          take: 15,
        },
        trialBookings: { orderBy: { scheduledStartAt: 'desc' }, take: 15 },
        tasks: { orderBy: { dueAt: 'asc' }, take: 25 },
        activities: {
          include: { actor: { select: { id: true, name: true, role: true } } },
          orderBy: { occurredAt: 'desc' },
          take: 50,
        },
      },
    });
    if (!contact) throw new NotFoundException('Contact not found.');

    if (ownerCtx && !ownerCtx.hasAllBranchAccess && contact.branchId) {
      resolveEffectiveBranchFilter(ownerCtx, contact.branchId, false);
    }

    const [dupScan, customFieldValues, supportTickets] = await Promise.all([
      this.findDuplicatesTx(this.prisma, organizationId, {
        phone: contact.displayPhone,
        email: contact.email,
        fullName: contact.fullName,
        excludeContactId: contact.id,
      }),
      this.prisma.crmCustomFieldValue.findMany({
        where: { organizationId, entityType: 'CONTACT', entityId: contact.id },
        include: { definition: true },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.supportTicket.findMany({
        where: { organizationId, contactId: contact.id },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ]);

    const cur = org.baseCurrency;
    const exp = org.currencyExponent;

    return {
      contact: {
        id: contact.id,
        organizationId: contact.organizationId,
        branchId: contact.branchId,
        branch: contact.branch,
        customerId: contact.customerId,
        contactCode: contact.contactCode,
        contactType: contact.contactType,
        fullName: contact.fullName,
        displayPhone: contact.displayPhone,
        normalizedE164: contact.normalizedE164,
        email: contact.email,
        companyName: contact.companyName,
        preferredLanguage: contact.preferredLanguage,
        preferredChannel: contact.preferredChannel,
        sourceChannelOrigin: contact.sourceChannelOrigin,
        status: contact.status,
        mergedIntoContactId: contact.mergedIntoContactId,
        notes: contact.notes,
        version: contact.version,
        createdAt: contact.createdAt.toISOString(),
        updatedAt: contact.updatedAt.toISOString(),
      },
      methods: contact.methods,
      relationships: [
        ...contact.relationshipsFrom.map((r) => ({
          id: r.id,
          direction: 'OUTBOUND' as const,
          relationLabel: r.relationLabel,
          notes: r.notes,
          peer: r.relatedContact,
        })),
        ...contact.relationshipsTo.map((r) => ({
          id: r.id,
          direction: 'INBOUND' as const,
          relationLabel: r.relationLabel,
          notes: r.notes,
          peer: r.primaryContact,
        })),
      ],
      consent: contact.consents[0] ?? null,
      leads: contact.leads.map((l) => ({
        id: l.id,
        leadNumber: l.leadNumber,
        fullName: l.fullName,
        status: l.status,
        priority: l.priority,
        originalSource: l.originalSource,
        membershipInterest: l.membershipInterest,
        currentStage: l.currentStage,
        branch: l.branch,
        assignedTo: l.assignedTo,
        estimatedValue: toMoney(l.estimatedValuePaise, cur, exp),
        nextFollowUpAt: l.nextFollowUpAt?.toISOString() ?? null,
        createdAt: l.createdAt.toISOString(),
      })),
      deals: contact.deals.map((d) => ({
        id: d.id,
        dealNumber: d.dealNumber,
        dealName: d.dealName,
        serviceKind: d.serviceKind,
        status: d.status,
        probabilityPct: d.probabilityPct,
        currentStage: d.currentStage,
        branch: d.branch,
        estimatedValue: toMoney(d.estimatedValuePaise, cur, exp),
        expectedCloseDate: d.expectedCloseDate?.toISOString().slice(0, 10) ?? null,
      })),
      quotations: contact.quotations.map((q) => ({
        id: q.id,
        quotationNumber: q.quotationNumber,
        status: q.status,
        issueDate: q.issueDate.toISOString().slice(0, 10),
        expiryDate: q.expiryDate.toISOString().slice(0, 10),
        grandTotal: toMoney(q.grandTotalPaise, cur, exp),
        convertedInvoiceId: q.convertedInvoiceId,
      })),
      trialBookings: contact.trialBookings,
      tasks: contact.tasks,
      activities: contact.activities,
      customerSummary: contact.customer
        ? {
            id: contact.customer.id,
            customerCode: contact.customer.customerCode,
            fullName: contact.customer.fullName,
            status: contact.customer.status,
            contracts: contact.customer.contracts,
            invoices: contact.customer.invoices.map((inv) => ({
              id: inv.id,
              invoiceNumber: inv.invoiceNumber,
              status: inv.status,
              paymentStatus: inv.paymentStatus,
              issueDate: inv.issueDate.toISOString().slice(0, 10),
              grandTotal: toMoney(inv.grandTotalPaise, cur, exp),
              balanceDue: toMoney(inv.outstandingPaise, cur, exp),
            })),
          }
        : null,
      customFields: customFieldValues.map((cv) => ({
        definitionId: cv.definitionId,
        fieldKey: cv.definition.fieldKey,
        label: cv.definition.label,
        fieldType: cv.definition.fieldType,
        valueJson: cv.valueJson,
      })),
      supportTickets,
      duplicateCandidates: dupScan,
    };
  }

  async updateContact(
    organizationId: string,
    actorUserId: string,
    contactId: string,
    dto: UpdateCrmContactDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const existing = await this.prisma.crmContact.findFirst({
      where: { id: contactId, organizationId },
    });
    if (!existing) throw new NotFoundException('Contact not found.');
    if (ownerCtx && !ownerCtx.hasAllBranchAccess && existing.branchId) {
      resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
    }
    if (dto.expectedVersion !== undefined && dto.expectedVersion !== existing.version) {
      throw new ConflictException(
        `Contact version mismatch: expected v${dto.expectedVersion}, actual v${existing.version}.`,
      );
    }

    const phone = dto.phone !== undefined ? normalizePhoneBundle(dto.phone) : undefined;
    const emailNorm = dto.email !== undefined ? normalizeEmailConservative(dto.email) : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.crmContact.update({
        where: { id: existing.id },
        data: {
          ...(dto.branchId !== undefined ? { branchId: dto.branchId || null } : {}),
          ...(dto.fullName !== undefined
            ? { fullName: sanitizeUntrustedText(dto.fullName, 120) }
            : {}),
          ...(phone
            ? {
                displayPhone: phone.displayPhone,
                normalizedPhone: phone.normalizedDigits,
                normalizedE164: phone.normalizedE164,
              }
            : {}),
          ...(dto.email !== undefined
            ? { email: dto.email?.trim() || null, normalizedEmail: emailNorm }
            : {}),
          ...(dto.companyName !== undefined
            ? { companyName: dto.companyName ? sanitizeUntrustedText(dto.companyName, 120) : null }
            : {}),
          ...(dto.preferredLanguage !== undefined
            ? { preferredLanguage: dto.preferredLanguage?.trim() || null }
            : {}),
          ...(dto.preferredChannel !== undefined ? { preferredChannel: dto.preferredChannel } : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes ? sanitizeUntrustedText(dto.notes, 1000) : null }
            : {}),
          version: { increment: 1 },
        },
      });

      const methodEntries: Array<{
        kind: CrmContactMethodKind;
        rawValue: string;
        normalizedValue: string;
      }> = [];
      if (phone?.normalizedDigits && phone.displayPhone) {
        methodEntries.push({
          kind: 'PHONE',
          rawValue: phone.displayPhone,
          normalizedValue: phone.normalizedE164 ?? phone.normalizedDigits,
        });
      }
      if (emailNorm && dto.email) {
        methodEntries.push({
          kind: 'EMAIL',
          rawValue: dto.email.trim(),
          normalizedValue: emailNorm,
        });
      }
      await this.upsertContactMethodsTx(tx, organizationId, next.id, methodEntries);
      return next;
    });

    await this.auditService.record({
      organizationId,
      branchId: updated.branchId,
      actorUserId,
      action: 'CRM_CONTACT_UPDATED',
      resourceType: 'CRM_CONTACT',
      resourceId: updated.id,
      metadata: { version: updated.version },
    });

    return updated;
  }

  async addContactMethod(
    organizationId: string,
    contactId: string,
    dto: AddCrmContactMethodDto,
  ) {
    const contact = await this.prisma.crmContact.findFirst({
      where: { id: contactId, organizationId },
    });
    if (!contact) throw new NotFoundException('Contact not found.');

    const raw = dto.rawValue.trim();
    let normalized = raw.toLowerCase();
    if (dto.kind === 'PHONE') {
      const bundle = normalizePhoneBundle(raw);
      normalized = bundle.normalizedE164 ?? bundle.normalizedDigits ?? raw;
    } else if (dto.kind === 'EMAIL') {
      const email = normalizeEmailConservative(raw);
      if (!email) throw new BadRequestException('Invalid email address.');
      normalized = email;
    } else if (dto.kind === 'INSTAGRAM_HANDLE') {
      normalized = raw.replace(/^@/, '').toLowerCase();
    }

    return this.prisma.crmContactMethod.upsert({
      where: {
        organizationId_kind_normalizedValue_contactId: {
          organizationId,
          kind: dto.kind,
          normalizedValue: normalized,
          contactId: contact.id,
        },
      },
      create: {
        organizationId,
        contactId: contact.id,
        kind: dto.kind,
        rawValue: raw,
        normalizedValue: normalized,
        isPrimary: dto.isPrimary ?? false,
        isVerified: dto.isVerified ?? false,
      },
      update: {
        rawValue: raw,
        ...(dto.isPrimary !== undefined ? { isPrimary: dto.isPrimary } : {}),
        ...(dto.isVerified !== undefined ? { isVerified: dto.isVerified } : {}),
      },
    });
  }

  async linkRelationship(
    organizationId: string,
    contactId: string,
    dto: LinkCrmContactRelationshipDto,
  ) {
    if (contactId === dto.relatedContactId) {
      throw new BadRequestException('Cannot link a contact to itself.');
    }
    const [primary, related] = await Promise.all([
      this.prisma.crmContact.findFirst({ where: { id: contactId, organizationId } }),
      this.prisma.crmContact.findFirst({ where: { id: dto.relatedContactId, organizationId } }),
    ]);
    if (!primary || !related) throw new NotFoundException('One or both contacts not found.');

    return this.prisma.crmContactRelationship.upsert({
      where: {
        primaryContactId_relatedContactId_relationLabel: {
          primaryContactId: primary.id,
          relatedContactId: related.id,
          relationLabel: dto.relationLabel,
        },
      },
      create: {
        organizationId,
        primaryContactId: primary.id,
        relatedContactId: related.id,
        relationLabel: dto.relationLabel,
        notes: dto.notes?.trim() || null,
      },
      update: {
        notes: dto.notes?.trim() || null,
      },
    });
  }

  async mergeContacts(
    organizationId: string,
    actorUserId: string,
    dto: MergeCrmEntitiesDto,
  ) {
    if (dto.primaryId === dto.secondaryId) {
      throw new BadRequestException('Primary and secondary contact IDs must differ.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "CrmContact"
        WHERE "organizationId" = ${organizationId} AND id IN (${dto.primaryId}, ${dto.secondaryId})
        FOR UPDATE
      `;
      if (locked.length !== 2) {
        throw new NotFoundException('Primary or secondary contact not found in organization.');
      }

      const [primary, secondary] = await Promise.all([
        tx.crmContact.findUniqueOrThrow({ where: { id: dto.primaryId } }),
        tx.crmContact.findUniqueOrThrow({ where: { id: dto.secondaryId } }),
      ]);

      if (primary.status !== 'ACTIVE' || secondary.status !== 'ACTIVE') {
        throw new ConflictException('Both contacts must be ACTIVE before merging.');
      }

      if (!primary.customerId && secondary.customerId) {
        await tx.crmContact.update({
          where: { id: primary.id },
          data: { customerId: secondary.customerId },
        });
      } else if (primary.customerId && secondary.customerId && primary.customerId !== secondary.customerId) {
        throw new ConflictException(
          'Cannot merge contacts already linked to two distinct billing Customers. Review customer accounts first.',
        );
      }

      await Promise.all([
        tx.crmLeadRecord.updateMany({
          where: { organizationId, contactId: secondary.id },
          data: { contactId: primary.id },
        }),
        tx.crmDeal.updateMany({
          where: { organizationId, contactId: secondary.id },
          data: { contactId: primary.id },
        }),
        tx.crmTrialBooking.updateMany({
          where: { organizationId, contactId: secondary.id },
          data: { contactId: primary.id },
        }),
        tx.crmQuotation.updateMany({
          where: { organizationId, contactId: secondary.id },
          data: { contactId: primary.id },
        }),
        tx.crmLeadConversion.updateMany({
          where: { organizationId, contactId: secondary.id },
          data: { contactId: primary.id },
        }),
        tx.crmFollowUpTask.updateMany({
          where: { organizationId, contactId: secondary.id },
          data: { contactId: primary.id },
        }),
        tx.crmActivity.updateMany({
          where: { organizationId, contactId: secondary.id },
          data: { contactId: primary.id },
        }),
        tx.crmInboundEvent.updateMany({
          where: { organizationId, contactId: secondary.id },
          data: { contactId: primary.id },
        }),
        tx.crmConversationReference.updateMany({
          where: { organizationId, contactId: secondary.id },
          data: { contactId: primary.id },
        }),
      ]);

      const secMethods = await tx.crmContactMethod.findMany({
        where: { organizationId, contactId: secondary.id },
      });
      await this.upsertContactMethodsTx(
        tx,
        organizationId,
        primary.id,
        secMethods.map((m) => ({
          kind: m.kind,
          rawValue: m.rawValue,
          normalizedValue: m.normalizedValue,
          isPrimary: false,
          isVerified: m.isVerified,
        })),
      );
      await tx.crmContactMethod.deleteMany({
        where: { organizationId, contactId: secondary.id },
      });

      const [primConsent, secConsent] = await Promise.all([
        tx.crmCommunicationConsent.findUnique({
          where: { organizationId_contactId: { organizationId, contactId: primary.id } },
        }),
        tx.crmCommunicationConsent.findUnique({
          where: { organizationId_contactId: { organizationId, contactId: secondary.id } },
        }),
      ]);
      if (secConsent) {
        if (primConsent) {
          await tx.crmCommunicationConsent.update({
            where: { id: primConsent.id },
            data: {
              globalOptOut: primConsent.globalOptOut || secConsent.globalOptOut,
              promotionalOptIn:
                primConsent.globalOptOut || secConsent.globalOptOut
                  ? false
                  : primConsent.promotionalOptIn && secConsent.promotionalOptIn,
            },
          });
          await tx.crmCommunicationConsent.delete({ where: { id: secConsent.id } });
        } else {
          await tx.crmCommunicationConsent.update({
            where: { id: secConsent.id },
            data: { contactId: primary.id },
          });
        }
      }

      const archivedSecondary = await tx.crmContact.update({
        where: { id: secondary.id },
        data: {
          status: 'MERGED',
          mergedIntoContactId: primary.id,
          version: { increment: 1 },
        },
      });

      const updatedPrimary = await tx.crmContact.update({
        where: { id: primary.id },
        data: {
          version: { increment: 1 },
          notes:
            primary.notes && secondary.notes
              ? `${primary.notes}\n[Merged ${secondary.contactCode}]: ${secondary.notes}`
              : primary.notes || secondary.notes,
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: primary.id,
          kind: 'NOTE',
          summary: `Human-approved contact merge: ${secondary.contactCode} -> ${primary.contactCode}`,
          detail: dto.reason.trim(),
          systemSource: 'MANUAL',
          actorUserId,
        },
      });

      return { primary: updatedPrimary, mergedSecondary: archivedSecondary };
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CRM_CONTACT_MERGED',
      resourceType: 'CRM_CONTACT',
      resourceId: result.primary.id,
      reason: dto.reason.trim(),
      metadata: {
        primaryId: dto.primaryId,
        secondaryId: dto.secondaryId,
      },
    });

    return result;
  }

  async mergeLeads(
    organizationId: string,
    actorUserId: string,
    dto: MergeCrmEntitiesDto,
  ) {
    if (dto.primaryId === dto.secondaryId) {
      throw new BadRequestException('Primary and secondary lead IDs must differ.');
    }

    const res = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "CrmLeadRecord"
        WHERE "organizationId" = ${organizationId} AND id IN (${dto.primaryId}, ${dto.secondaryId})
        FOR UPDATE
      `;
      if (locked.length !== 2) {
        throw new NotFoundException('Primary or secondary lead not found.');
      }

      const [primary, secondary] = await Promise.all([
        tx.crmLeadRecord.findUniqueOrThrow({ where: { id: dto.primaryId } }),
        tx.crmLeadRecord.findUniqueOrThrow({ where: { id: dto.secondaryId } }),
      ]);

      if (primary.status === 'MERGED' || secondary.status === 'MERGED') {
        throw new ConflictException('One of the leads is already merged.');
      }
      if (secondary.status === 'CONVERTED') {
        throw new ConflictException('Cannot merge an already CONVERTED secondary lead into another lead.');
      }

      await Promise.all([
        tx.crmDeal.updateMany({ where: { organizationId, leadId: secondary.id }, data: { leadId: primary.id } }),
        tx.crmTrialBooking.updateMany({ where: { organizationId, leadId: secondary.id }, data: { leadId: primary.id } }),
        tx.crmQuotation.updateMany({ where: { organizationId, leadId: secondary.id }, data: { leadId: primary.id } }),
        tx.crmFollowUpTask.updateMany({ where: { organizationId, leadId: secondary.id }, data: { leadId: primary.id } }),
        tx.crmActivity.updateMany({ where: { organizationId, leadId: secondary.id }, data: { leadId: primary.id } }),
        tx.crmClassificationResult.updateMany({ where: { organizationId, leadId: secondary.id }, data: { leadId: primary.id } }),
        tx.crmInboundEvent.updateMany({ where: { organizationId, createdLeadId: secondary.id }, data: { createdLeadId: primary.id } }),
        tx.crmMessageDraft.updateMany({ where: { organizationId, leadId: secondary.id }, data: { leadId: primary.id } }),
      ]);

      await tx.crmLeadRecord.update({
        where: { id: secondary.id },
        data: {
          status: 'MERGED',
          mergedIntoLeadId: primary.id,
          version: { increment: 1 },
        },
      });

      const mergedPrimary = await tx.crmLeadRecord.update({
        where: { id: primary.id },
        data: {
          version: { increment: 1 },
          notes:
            primary.notes && secondary.notes
              ? `${primary.notes}\n[Merged ${secondary.leadNumber}]: ${secondary.notes}`
              : primary.notes || secondary.notes,
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: primary.contactId,
          leadId: primary.id,
          kind: 'NOTE',
          summary: `Human-approved lead merge: ${secondary.leadNumber} -> ${primary.leadNumber}`,
          detail: dto.reason.trim(),
          systemSource: 'MANUAL',
          actorUserId,
        },
      });

      return { primaryId: mergedPrimary.id, secondaryId: secondary.id, leadNumber: mergedPrimary.leadNumber };
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CRM_LEAD_MERGED',
      resourceType: 'CRM_LEAD',
      resourceId: res.primaryId,
      reason: dto.reason.trim(),
      metadata: { secondaryId: dto.secondaryId },
    });

    return res;
  }

  async updateConsent(
    organizationId: string,
    actorUserId: string,
    dto: UpdateCrmConsentDto,
  ) {
    if (!dto.contactId && !dto.customerId) {
      throw new BadRequestException('Either contactId or customerId must be provided.');
    }

    const now = new Date();
    const consent = await this.prisma.$transaction(async (tx) => {
      if (dto.contactId) {
        const c = await tx.crmContact.findFirst({ where: { id: dto.contactId, organizationId } });
        if (!c) throw new NotFoundException('Contact not found.');
        return tx.crmCommunicationConsent.upsert({
          where: { organizationId_contactId: { organizationId, contactId: c.id } },
          create: {
            organizationId,
            contactId: c.id,
            customerId: dto.customerId ?? c.customerId ?? null,
            operationalOptIn: dto.operationalOptIn ?? true,
            membershipRemindersOptIn: dto.membershipRemindersOptIn ?? false,
            paymentNoticesOptIn: dto.paymentNoticesOptIn ?? false,
            trialFollowUpOptIn: dto.trialFollowUpOptIn ?? false,
            promotionalOptIn: dto.globalOptOut ? false : (dto.promotionalOptIn ?? false),
            preferredChannel: dto.preferredChannel ?? c.preferredChannel ?? 'NONE',
            globalOptOut: dto.globalOptOut ?? false,
            consentSource: dto.consentSource ?? 'MANUAL',
            consentedAt: dto.globalOptOut ? null : now,
            revokedAt: dto.globalOptOut ? now : null,
            updatedByUserId: actorUserId,
          },
          update: {
            ...(dto.operationalOptIn !== undefined ? { operationalOptIn: dto.operationalOptIn } : {}),
            ...(dto.membershipRemindersOptIn !== undefined
              ? { membershipRemindersOptIn: dto.membershipRemindersOptIn }
              : {}),
            ...(dto.paymentNoticesOptIn !== undefined
              ? { paymentNoticesOptIn: dto.paymentNoticesOptIn }
              : {}),
            ...(dto.trialFollowUpOptIn !== undefined
              ? { trialFollowUpOptIn: dto.trialFollowUpOptIn }
              : {}),
            ...(dto.promotionalOptIn !== undefined
              ? { promotionalOptIn: dto.globalOptOut ? false : dto.promotionalOptIn }
              : {}),
            ...(dto.preferredChannel !== undefined ? { preferredChannel: dto.preferredChannel } : {}),
            ...(dto.globalOptOut !== undefined
              ? {
                  globalOptOut: dto.globalOptOut,
                  ...(dto.globalOptOut
                    ? { promotionalOptIn: false, membershipRemindersOptIn: false, trialFollowUpOptIn: false, revokedAt: now }
                    : { consentedAt: now, revokedAt: null }),
                }
              : {}),
            consentSource: dto.consentSource ?? 'MANUAL',
            updatedByUserId: actorUserId,
          },
        });
      }

      const cust = await tx.customer.findFirst({ where: { id: dto.customerId!, organizationId } });
      if (!cust) throw new NotFoundException('Customer not found.');
      return tx.crmCommunicationConsent.upsert({
        where: { organizationId_customerId: { organizationId, customerId: cust.id } },
        create: {
          organizationId,
          customerId: cust.id,
          operationalOptIn: dto.operationalOptIn ?? true,
          membershipRemindersOptIn: dto.membershipRemindersOptIn ?? false,
          paymentNoticesOptIn: dto.paymentNoticesOptIn ?? false,
          trialFollowUpOptIn: dto.trialFollowUpOptIn ?? false,
          promotionalOptIn: dto.globalOptOut ? false : (dto.promotionalOptIn ?? false),
          preferredChannel: dto.preferredChannel ?? 'NONE',
          globalOptOut: dto.globalOptOut ?? false,
          consentSource: dto.consentSource ?? 'MANUAL',
          consentedAt: dto.globalOptOut ? null : now,
          revokedAt: dto.globalOptOut ? now : null,
          updatedByUserId: actorUserId,
        },
        update: {
          ...(dto.operationalOptIn !== undefined ? { operationalOptIn: dto.operationalOptIn } : {}),
          ...(dto.membershipRemindersOptIn !== undefined
            ? { membershipRemindersOptIn: dto.membershipRemindersOptIn }
            : {}),
          ...(dto.paymentNoticesOptIn !== undefined
            ? { paymentNoticesOptIn: dto.paymentNoticesOptIn }
            : {}),
          ...(dto.trialFollowUpOptIn !== undefined
            ? { trialFollowUpOptIn: dto.trialFollowUpOptIn }
            : {}),
          ...(dto.promotionalOptIn !== undefined
            ? { promotionalOptIn: dto.globalOptOut ? false : dto.promotionalOptIn }
            : {}),
          ...(dto.preferredChannel !== undefined ? { preferredChannel: dto.preferredChannel } : {}),
          ...(dto.globalOptOut !== undefined
            ? {
                globalOptOut: dto.globalOptOut,
                ...(dto.globalOptOut
                  ? { promotionalOptIn: false, membershipRemindersOptIn: false, trialFollowUpOptIn: false, revokedAt: now }
                  : { consentedAt: now, revokedAt: null }),
              }
            : {}),
          consentSource: dto.consentSource ?? 'MANUAL',
          updatedByUserId: actorUserId,
        },
      });
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CRM_CONSENT_UPDATED',
      resourceType: 'CRM_CONSENT',
      resourceId: consent.id,
      metadata: {
        contactId: consent.contactId,
        customerId: consent.customerId,
        globalOptOut: consent.globalOptOut,
      },
    });

    return consent;
  }

  async importCsv(
    organizationId: string,
    actorUserId: string,
    dto: ImportCrmCsvDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false)!
      : dto.branchId;

    const rows = parseRfc4180Csv(dto.csvText);
    if (rows.length < 2) {
      throw new BadRequestException('CSV must contain a header row and at least one data row.');
    }
    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const dataRows = rows.slice(1);
    const fileHash = sha256Hex(`${effBranch}:${dto.csvText.trim()}`);

    if (!dto.dryRun) {
      const existingBatch = await this.prisma.crmImportBatch.findUnique({
        where: { organizationId_fileHash: { organizationId, fileHash } },
      });
      if (existingBatch) {
        return {
          idempotentReplay: true,
          dryRun: false,
          batch: existingBatch,
        };
      }
    }

    const colIdx = (logical: string, aliases: string[]): number => {
      const mapped = dto.columnMap?.[logical]?.trim().toLowerCase();
      if (mapped && headers.includes(mapped)) return headers.indexOf(mapped);
      for (const a of aliases) {
        const idx = headers.indexOf(a);
        if (idx >= 0) return idx;
      }
      return -1;
    };

    const nameIdx = colIdx('fullName', ['fullname', 'full_name', 'name']);
    const phoneIdx = colIdx('phone', ['phone', 'mobile', 'phone_number', 'contact']);
    const emailIdx = colIdx('email', ['email', 'email_address']);
    const interestIdx = colIdx('membershipInterest', ['interest', 'membership_interest', 'plan']);
    const sourceIdx = colIdx('source', ['source', 'lead_source']);
    const notesIdx = colIdx('notes', ['notes', 'remark', 'remarks']);

    const { organization, legalEntity } = await this.setupService.resolveEntity(organizationId);
    const defaultPipeline = await this.pipelines.ensureBootstrapped(organizationId);
    const firstStage =
      defaultPipeline.stages.find((s) => s.code === 'NEW_LEAD') ?? defaultPipeline.stages[0];

    const previewErrors: Array<{ row: number; reason: string }> = [];
    let createdCount = 0;
    let skippedDupCount = 0;
    const duplicateRows: Array<{ row: number; name: string; matches: number }> = [];

    const validSourceCategories = new Set<string>(Object.values(CrmSourceCategory));

    const batchResult = await this.prisma.$transaction(async (tx) => {
      const br = await tx.branch.findFirst({ where: { id: effBranch, organizationId } });
      if (!br) throw new NotFoundException('Branch not found.');

      for (let i = 0; i < dataRows.length; i++) {
        const r = dataRows[i];
        const rowNum = i + 2;
        const fullName = nameIdx >= 0 ? sanitizeUntrustedText(r[nameIdx], 120) : '';
        const rawPhone = phoneIdx >= 0 ? (r[phoneIdx] ?? '').trim() : '';
        const rawEmail = emailIdx >= 0 ? (r[emailIdx] ?? '').trim() : '';
        const interest = interestIdx >= 0 ? sanitizeUntrustedText(r[interestIdx], 150) : '';
        const notes = notesIdx >= 0 ? sanitizeUntrustedText(r[notesIdx], 500) : '';
        const rawSource = sourceIdx >= 0 ? (r[sourceIdx] ?? '').trim().toUpperCase() : '';
        const sourceCat: CrmSourceCategory = validSourceCategories.has(rawSource)
          ? (rawSource as CrmSourceCategory)
          : (dto.sourceCategory ?? 'MANUAL');

        if (!fullName && !rawPhone && !rawEmail) {
          previewErrors.push({ row: rowNum, reason: 'Row missing name, phone, and email.' });
          continue;
        }

        const phone = normalizePhoneBundle(rawPhone);
        const emailNorm = normalizeEmailConservative(rawEmail);
        const dup = await this.findDuplicatesTx(tx, organizationId, {
          phone: rawPhone,
          email: rawEmail,
          fullName,
        });

        if (dup.candidates.length > 0) {
          skippedDupCount += 1;
          duplicateRows.push({
            row: rowNum,
            name: fullName || rawPhone || rawEmail,
            matches: dup.candidates.length,
          });
          continue;
        }

        if (dto.dryRun) {
          createdCount += 1;
          continue;
        }

        const [contactCode, leadNumber] = await Promise.all([
          allocateOperationalNumberTx(tx, organization.id, legalEntity.id, 'CRM_CONTACT', 'CON'),
          allocateOperationalNumberTx(tx, organization.id, legalEntity.id, 'CRM_LEAD', 'LD'),
        ]);

        const contact = await tx.crmContact.create({
          data: {
            organizationId,
            branchId: br.id,
            contactCode,
            fullName: fullName || phone.displayPhone || emailNorm || leadNumber,
            displayPhone: phone.displayPhone,
            normalizedPhone: phone.normalizedDigits,
            normalizedE164: phone.normalizedE164,
            email: rawEmail || null,
            normalizedEmail: emailNorm,
            sourceChannelOrigin: sourceCat,
            notes: notes || null,
            createdByUserId: actorUserId,
          },
        });

        const methodEntries: Array<{
          kind: CrmContactMethodKind;
          rawValue: string;
          normalizedValue: string;
          isPrimary?: boolean;
        }> = [];
        if (phone.normalizedDigits && phone.displayPhone) {
          methodEntries.push({
            kind: 'PHONE',
            rawValue: phone.displayPhone,
            normalizedValue: phone.normalizedE164 ?? phone.normalizedDigits,
            isPrimary: true,
          });
        }
        if (emailNorm && rawEmail) {
          methodEntries.push({
            kind: 'EMAIL',
            rawValue: rawEmail,
            normalizedValue: emailNorm,
            isPrimary: true,
          });
        }
        await this.upsertContactMethodsTx(tx, organizationId, contact.id, methodEntries);

        await this.createInitialConsentPreservingSuppressionTx(tx, {
          organizationId,
          contactId: contact.id,
          normalizedPhone: phone.normalizedDigits,
          consentSource: 'CSV_IMPORT',
          actorUserId,
        });

        await tx.crmLeadRecord.create({
          data: {
            organizationId,
            branchId: br.id,
            contactId: contact.id,
            pipelineId: defaultPipeline.id,
            currentStageId: firstStage.id,
            assignedToUserId: dto.assignedToUserId ?? null,
            leadNumber,
            fullName: fullName || null,
            displayPhone: phone.displayPhone,
            normalizedPhone: phone.normalizedDigits,
            normalizedE164: phone.normalizedE164,
            email: rawEmail || null,
            normalizedEmail: emailNorm,
            originalSource: sourceCat,
            latestSource: sourceCat,
            membershipInterest: interest || null,
            notes: notes || null,
            createdByUserId: actorUserId,
          },
        });
        createdCount += 1;
      }

      if (dto.dryRun) {
        return null;
      }

      return tx.crmImportBatch.create({
        data: {
          organizationId,
          branchId: br.id,
          sourceCategory: dto.sourceCategory ?? 'MANUAL',
          fileHash,
          fileName: sanitizeUntrustedText(dto.fileName, 120),
          totalRows: dataRows.length,
          createdCount,
          skippedDupCount,
          errorCount: previewErrors.length,
          errorsJson: previewErrors.length ? JSON.stringify(previewErrors.slice(0, 100)) : null,
          importedByUserId: actorUserId,
        },
      });
    });

    if (!dto.dryRun && batchResult) {
      await this.auditService.record({
        organizationId,
        branchId: effBranch,
        actorUserId,
        action: 'CRM_CSV_IMPORTED',
        resourceType: 'CRM_IMPORT_BATCH',
        resourceId: batchResult.id,
        metadata: {
          totalRows: dataRows.length,
          createdCount,
          skippedDupCount,
          errorCount: previewErrors.length,
        },
      });
    }

    return {
      idempotentReplay: false,
      dryRun: Boolean(dto.dryRun),
      totalRows: dataRows.length,
      createdCount,
      skippedDupCount,
      errorCount: previewErrors.length,
      errors: previewErrors,
      duplicateRows,
      batch: batchResult,
    };
  }

  async exportLeadsCsv(
    organizationId: string,
    query: { branchId?: string; status?: string },
    ownerCtx?: OwnerResolvedContext,
  ): Promise<string> {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, query.branchId, true)
      : query.branchId;

    const leads = await this.prisma.crmLeadRecord.findMany({
      where: {
        organizationId,
        status: query.status ? (query.status as Prisma.EnumCrmLeadStatusFilter) : { not: 'MERGED' },
        ...(effBranch
          ? { branchId: effBranch }
          : ownerCtx && !ownerCtx.hasAllBranchAccess
            ? { branchId: { in: ownerCtx.allowedBranchIds } }
            : {}),
      },
      include: {
        branch: { select: { code: true, name: true } },
        currentStage: { select: { name: true } },
        assignedTo: { select: { name: true } },
      },
      orderBy: { enquiryAt: 'desc' },
      take: 5000,
    });

    const header = [
      'LeadNumber',
      'FullName',
      'Phone',
      'Email',
      'Branch',
      'Stage',
      'Status',
      'Priority',
      'Source',
      'Interest',
      'EstimatedValuePaise',
      'AssignedTo',
      'EnquiryAt',
      'Notes',
    ]
      .map(escapeCsvCell)
      .join(',');

    const lines = leads.map((l) =>
      [
        l.leadNumber,
        l.fullName ?? '',
        l.displayPhone ?? '',
        l.email ?? '',
        l.branch.name,
        l.currentStage.name,
        l.status,
        l.priority,
        l.originalSource,
        l.membershipInterest ?? '',
        l.estimatedValuePaise.toString(),
        l.assignedTo?.name ?? '',
        l.enquiryAt.toISOString(),
        l.notes ?? '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );

    return [header, ...lines].join('\n');
  }

  /**
   * Preserves prior active STOP / opt-out suppressions across contact recreation & CSV reimports.
   */
  async createInitialConsentPreservingSuppressionTx(
    tx: Prisma.TransactionClient,
    params: {
      organizationId: string;
      contactId: string;
      customerId?: string | null;
      normalizedPhone?: string | null;
      promotionalOptIn?: boolean;
      preferredChannel?: PreferredContactChannel;
      consentSource: string;
      actorUserId: string;
    },
  ) {
    const priorSuppression = params.normalizedPhone
      ? await tx.contactSuppression.findFirst({
          where: {
            organizationId: params.organizationId,
            normalizedPhone: params.normalizedPhone,
            isActive: true,
          },
        })
      : null;

    const now = new Date();
    const isSuppressed = Boolean(priorSuppression);
    return tx.crmCommunicationConsent.create({
      data: {
        organizationId: params.organizationId,
        contactId: params.contactId,
        customerId: params.customerId ?? null,
        operationalOptIn: !isSuppressed,
        promotionalOptIn: isSuppressed ? false : Boolean(params.promotionalOptIn),
        globalOptOut: isSuppressed,
        revokedAt: isSuppressed ? priorSuppression!.suppressedAt : null,
        preferredChannel: params.preferredChannel ?? 'NONE',
        consentSource: isSuppressed ? 'PRIOR_SUPPRESSION_CARRIED_OVER' : params.consentSource,
        consentedAt: isSuppressed ? null : now,
        updatedByUserId: params.actorUserId,
      },
    });
  }
}
