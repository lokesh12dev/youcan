import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { MessageTemplateCategory, MessageTemplateStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { CreateQuickReplyDto, UpsertMessageTemplateDto } from './communication.dto';

const DEFAULT_GYM_QUICK_REPLIES = [
  {
    shortcut: '/pricing',
    title: 'Membership & PT Pricing',
    category: 'SALES',
    contentText:
      'Vanakkam {{MemberName}}! At {{GymName}} ({{BranchName}}), memberships start at ₹1,499/mo, 3M Transformation ₹3,999, and 12M Pro ₹11,999 with coach check-ins. Shall I book a complimentary tour?',
    isSystem: true,
  },
  {
    shortcut: '/trial',
    title: 'Free Trial Slot',
    category: 'SALES',
    contentText:
      'Vanakkam {{MemberName}}! We would love to host you for a complimentary gym + AI form assessment at {{BranchName}}. Which slot suits you — Morning (6–10 AM) or Evening (5–9 PM)?',
    isSystem: true,
  },
  {
    shortcut: '/hours',
    title: 'Branch Hours & Facilities',
    category: 'SUPPORT',
    contentText:
      '{{BranchName}} is open Mon–Sat 5:30 AM – 10:30 PM and Sun 6:30 AM – 8:30 PM. Climate-controlled strength floor, functional turf, and locker showers are included.',
    isSystem: true,
  },
  {
    shortcut: '/pt',
    title: '1-on-1 Coaching Details',
    category: 'SALES',
    contentText:
      'Hi {{MemberName}}, our 1-on-1 Personal Training includes custom workout splits, weekly body-composition check-ins, and nutrition review in the FORGE app. Want our coach to call you?',
    isSystem: true,
  },
  {
    shortcut: '/dues',
    title: 'Invoice & Renewal Reminder',
    category: 'BILLING',
    contentText:
      'Vanakkam {{MemberName}}, gentle reminder from {{GymName}} ({{BranchName}}) regarding your pending invoice/renewal. Reply if you would like a fresh PDF invoice copy sent right here.',
    isSystem: true,
  },
  {
    shortcut: '/tamil',
    title: 'Tamil Welcome Greeting',
    category: 'SALES',
    contentText:
      'வணக்கம் {{MemberName}}! FORGE Fitness ({{BranchName}}) உங்களை வரவேற்கிறது. இலவச ட்ரையல் மற்றும் உறுப்பினர் விவரங்களுக்கு உங்கள் விருப்பமான நேரத்தை சொல்லுங்கள்!',
    isSystem: true,
  },
];

export interface TemplateVariableMeta {
  key: string;
  source: string;
  dataType: 'STRING' | 'MONEY' | 'DATE' | 'TIME';
  requiredPermission: string;
  categories: MessageTemplateCategory[];
  missingBehavior: 'FAIL_RENDER' | 'FALLBACK_EMPTY';
}

export const VARIABLE_REGISTRY: Record<string, TemplateVariableMeta> = {
  MemberName: {
    key: 'MemberName',
    source: 'Customer / Contact Master',
    dataType: 'STRING',
    requiredPermission: 'CUSTOMER_READ',
    categories: ['ENQUIRY', 'MEMBERSHIP', 'FINANCIAL', 'OPERATIONAL', 'PROMOTIONAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  GymName: {
    key: 'GymName',
    source: 'Organization Master',
    dataType: 'STRING',
    requiredPermission: 'ORG_READ',
    categories: ['ENQUIRY', 'MEMBERSHIP', 'FINANCIAL', 'OPERATIONAL', 'PROMOTIONAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  BranchName: {
    key: 'BranchName',
    source: 'Branch Master',
    dataType: 'STRING',
    requiredPermission: 'BRANCH_READ',
    categories: ['ENQUIRY', 'MEMBERSHIP', 'FINANCIAL', 'OPERATIONAL', 'PROMOTIONAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  MembershipPlan: {
    key: 'MembershipPlan',
    source: 'MembershipPlan / Contract',
    dataType: 'STRING',
    requiredPermission: 'MEMBERSHIP_LIFECYCLE_READ',
    categories: ['ENQUIRY', 'MEMBERSHIP', 'FINANCIAL', 'PROMOTIONAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  MembershipStartDate: {
    key: 'MembershipStartDate',
    source: 'MembershipContract',
    dataType: 'DATE',
    requiredPermission: 'MEMBERSHIP_LIFECYCLE_READ',
    categories: ['MEMBERSHIP'],
    missingBehavior: 'FAIL_RENDER',
  },
  MembershipExpiryDate: {
    key: 'MembershipExpiryDate',
    source: 'MembershipContract',
    dataType: 'DATE',
    requiredPermission: 'MEMBERSHIP_LIFECYCLE_READ',
    categories: ['MEMBERSHIP', 'OPERATIONAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  OutstandingAmount: {
    key: 'OutstandingAmount',
    source: 'Invoice.outstandingPaise',
    dataType: 'MONEY',
    requiredPermission: 'BILLING_READ',
    categories: ['FINANCIAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  InvoiceNumber: {
    key: 'InvoiceNumber',
    source: 'Invoice.invoiceNumber',
    dataType: 'STRING',
    requiredPermission: 'BILLING_READ',
    categories: ['FINANCIAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  InvoiceAmount: {
    key: 'InvoiceAmount',
    source: 'Invoice.grandTotalPaise',
    dataType: 'MONEY',
    requiredPermission: 'BILLING_READ',
    categories: ['FINANCIAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  PaidAmount: {
    key: 'PaidAmount',
    source: 'Invoice.paidPaise',
    dataType: 'MONEY',
    requiredPermission: 'BILLING_READ',
    categories: ['FINANCIAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  DueDate: {
    key: 'DueDate',
    source: 'Invoice.dueDate',
    dataType: 'DATE',
    requiredPermission: 'BILLING_READ',
    categories: ['FINANCIAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  PaymentAmount: {
    key: 'PaymentAmount',
    source: 'Payment.amountPaise',
    dataType: 'MONEY',
    requiredPermission: 'BILLING_READ',
    categories: ['FINANCIAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  ReceiptNumber: {
    key: 'ReceiptNumber',
    source: 'PaymentReceipt.receiptNumber',
    dataType: 'STRING',
    requiredPermission: 'BILLING_READ',
    categories: ['FINANCIAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  QuotationNumber: {
    key: 'QuotationNumber',
    source: 'CrmQuotation.quotationNumber',
    dataType: 'STRING',
    requiredPermission: 'CRM_READ',
    categories: ['FINANCIAL', 'ENQUIRY'],
    missingBehavior: 'FAIL_RENDER',
  },
  QuotationExpiryDate: {
    key: 'QuotationExpiryDate',
    source: 'CrmQuotation.validUntil',
    dataType: 'DATE',
    requiredPermission: 'CRM_READ',
    categories: ['FINANCIAL', 'ENQUIRY'],
    missingBehavior: 'FAIL_RENDER',
  },
  TrainerName: {
    key: 'TrainerName',
    source: 'TrainingAppointment.trainer',
    dataType: 'STRING',
    requiredPermission: 'PT_SCHEDULE_READ',
    categories: ['OPERATIONAL'],
    missingBehavior: 'FAIL_RENDER',
  },
  AppointmentDate: {
    key: 'AppointmentDate',
    source: 'Appointment',
    dataType: 'DATE',
    requiredPermission: 'PT_SCHEDULE_READ',
    categories: ['OPERATIONAL', 'ENQUIRY'],
    missingBehavior: 'FAIL_RENDER',
  },
  AppointmentTime: {
    key: 'AppointmentTime',
    source: 'Appointment',
    dataType: 'TIME',
    requiredPermission: 'PT_SCHEDULE_READ',
    categories: ['OPERATIONAL', 'ENQUIRY'],
    missingBehavior: 'FAIL_RENDER',
  },
};

const SEED_PRESET_TEMPLATES: Array<{
  code: string;
  name: string;
  category: MessageTemplateCategory;
  language: string;
  bodyText: string;
}> = [
  {
    code: 'INVOICE_NOTICE_EN',
    name: 'Electronic Invoice Notice (English)',
    category: 'FINANCIAL',
    language: 'EN',
    bodyText:
      'Hi {{MemberName}},\n\nThank you for choosing {{GymName}}.\n\nYour invoice {{InvoiceNumber}} for {{InvoiceAmount}} is attached.\n\nAmount received: {{PaidAmount}}\nBalance due: {{OutstandingAmount}}\n\nPlease contact us if you have any questions.\n— {{GymName}}',
  },
  {
    code: 'INVOICE_NOTICE_TA',
    name: 'Electronic Invoice Notice (Tamil)',
    category: 'FINANCIAL',
    language: 'TA',
    bodyText:
      'வணக்கம் {{MemberName}},\n\n{{GymName}} தேர்ந்தெடுத்ததற்கு நன்றி.\n\nஉங்கள் ரசீது / இன்வாய்ஸ் {{InvoiceNumber}} (மொத்தம்: {{InvoiceAmount}}) இணைக்கப்பட்டுள்ளது.\n\nசெலுத்திய தொகை: {{PaidAmount}}\nமீதித் தொகை: {{OutstandingAmount}}\n— {{GymName}}',
  },
  {
    code: 'PAYMENT_RECEIPT_EN',
    name: 'Payment Receipt Confirmation (English)',
    category: 'FINANCIAL',
    language: 'EN',
    bodyText:
      'Hi {{MemberName}},\n\nWe have recorded your payment of {{PaymentAmount}}.\n\nYour payment receipt {{ReceiptNumber}} is attached.\n\nThank you.\n— {{GymName}}',
  },
  {
    code: 'PAYMENT_RECEIPT_TA',
    name: 'Payment Receipt Confirmation (Tamil)',
    category: 'FINANCIAL',
    language: 'TA',
    bodyText:
      'வணக்கம் {{MemberName}},\n\n{{PaymentAmount}} கட்டணம் பெறப்பட்டது.\n\nஉங்கள் கட்டண ரசீது {{ReceiptNumber}} இணைக்கப்பட்டுள்ளது.\nநன்றி.\n— {{GymName}}',
  },
  {
    code: 'QUOTATION_NOTICE_EN',
    name: 'Official Quotation Share (English)',
    category: 'FINANCIAL',
    language: 'EN',
    bodyText:
      'Hi {{MemberName}},\n\nPlease find your quotation {{QuotationNumber}} from {{GymName}} ({{BranchName}}), valid until {{QuotationExpiryDate}}.\n— {{GymName}}',
  },
  {
    code: 'MEMBERSHIP_EXPIRY_EN',
    name: 'Membership Renewal Reminder (English)',
    category: 'MEMBERSHIP',
    language: 'EN',
    bodyText:
      'Hi {{MemberName}},\n\nYour {{MembershipPlan}} membership at {{GymName}} expires on {{MembershipExpiryDate}}.\n\nIf you would like to renew or discuss available plans, please contact us.\n— {{GymName}}',
  },
  {
    code: 'PAYMENT_REMINDER_EN',
    name: 'Payment Due Reminder (English)',
    category: 'FINANCIAL',
    language: 'EN',
    bodyText:
      'Hi {{MemberName}},\n\nThis is a friendly reminder regarding invoice {{InvoiceNumber}} with current balance due of {{OutstandingAmount}} (due {{DueDate}}).\n— {{GymName}}',
  },
  {
    code: 'ENQUIRY_WELCOME_EN',
    name: 'Enquiry Welcome Reply (English)',
    category: 'ENQUIRY',
    language: 'EN',
    bodyText:
      'Hi {{MemberName}}, thank you for contacting {{GymName}} ({{BranchName}}). Our team will assist you with verified plan and trial details shortly.',
  },
  {
    code: 'APPOINTMENT_REMINDER_EN',
    name: 'PT / Trial Appointment Reminder (English)',
    category: 'OPERATIONAL',
    language: 'EN',
    bodyText:
      'Hi {{MemberName}}, your session at {{GymName}} ({{BranchName}}) with {{TrainerName}} is scheduled for {{AppointmentDate}} at {{AppointmentTime}}.',
  },
];

const UNSAFE_EXPR_PATTERN = /(<script|\$\{|__proto__|constructor|prototype|eval\(|Function\(|;\s*(DROP|DELETE|SELECT))/i;

@Injectable()
export class CommunicationTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: OwnerAuditService,
  ) {}

  getVariableRegistry() {
    return Object.values(VARIABLE_REGISTRY);
  }

  extractTemplatePlaceholders(bodyText: string): string[] {
    if (UNSAFE_EXPR_PATTERN.test(bodyText)) {
      throw new BadRequestException(
        'Unsafe script, template literal, or SQL expression rejected in template body.',
      );
    }
    const keys = new Set<string>();
    const matches = bodyText.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g);
    for (const m of matches) {
      const key = m[1].trim();
      if (!/^[A-Za-z][A-Za-z0-9_]{1,40}$/.test(key) || !VARIABLE_REGISTRY[key]) {
        throw new BadRequestException(
          `Unknown or unsupported template variable "{{${key}}}". Use only registered FORGE variables.`,
        );
      }
      keys.add(key);
    }
    return Array.from(keys);
  }

  renderDeterministic(bodyText: string, variables: Record<string, string | undefined | null>) {
    const keys = this.extractTemplatePlaceholders(bodyText);
    const missing: string[] = [];
    let rendered = bodyText;
    for (const key of keys) {
      const rawVal = variables[key];
      if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') {
        missing.push(key);
        continue;
      }
      const safeVal = String(rawVal).replace(/[\x00-\x08\x0b-\x1f]/g, '');
      const tokenRegex = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'g');
      rendered = rendered.replace(tokenRegex, safeVal);
    }
    if (missing.length > 0) {
      throw new BadRequestException(
        `Cannot send unresolved template placeholders: missing values for ${missing.join(', ')}.`,
      );
    }
    if (/\{\{[^}]+\}\}/.test(rendered)) {
      throw new BadRequestException('Template still contains unresolved placeholder tokens.');
    }
    return { renderedText: rendered, usedKeys: keys };
  }

  async ensurePresetsBootstrapped(organizationId: string) {
    const count = await this.prisma.messageTemplate.count({ where: { organizationId } });
    if (count > 0) return;

    for (const preset of SEED_PRESET_TEMPLATES) {
      const keys = this.extractTemplatePlaceholders(preset.bodyText);
      const tpl = await this.prisma.messageTemplate.create({
        data: {
          organizationId,
          code: preset.code,
          name: preset.name,
          category: preset.category,
          language: preset.language,
          status: 'APPROVED',
          currentVersion: 1,
          isSystemPreset: true,
        },
      });
      await this.prisma.messageTemplateVersion.create({
        data: {
          organizationId,
          templateId: tpl.id,
          versionNumber: 1,
          bodyText: preset.bodyText,
          variableKeysJson: JSON.stringify(keys),
          isApproved: true,
          approvedAt: new Date(),
        },
      });
    }
  }

  async listTemplates(organizationId: string, query?: { category?: string; language?: string; search?: string }) {
    await this.ensurePresetsBootstrapped(organizationId);
    const templates = await this.prisma.messageTemplate.findMany({
      where: {
        organizationId,
        ...(query?.category ? { category: query.category as MessageTemplateCategory } : {}),
        ...(query?.language ? { language: query.language.toUpperCase() } : {}),
        ...(query?.search
          ? {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' } },
                { code: { contains: query.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        versions: { orderBy: { versionNumber: 'desc' }, take: 5 },
      },
      orderBy: [{ category: 'asc' }, { code: 'asc' }],
    });

    return {
      templates,
      variableRegistry: this.getVariableRegistry(),
    };
  }

  async upsertTemplate(
    organizationId: string,
    actorUserId: string,
    canApprove: boolean,
    dto: UpsertMessageTemplateDto,
  ) {
    await this.ensurePresetsBootstrapped(organizationId);
    const code = dto.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    const lang = dto.language.trim().toUpperCase();
    const variableKeys = this.extractTemplatePlaceholders(dto.bodyText);
    const approved = Boolean(dto.approveImmediately && canApprove);
    const status: MessageTemplateStatus =
      dto.status ?? (approved ? 'APPROVED' : 'DRAFT');

    const saved = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.messageTemplate.findUnique({
        where: {
          organizationId_code_language: {
            organizationId,
            code,
            language: lang,
          },
        },
      });

      if (!existing) {
        const tpl = await tx.messageTemplate.create({
          data: {
            organizationId,
            code,
            name: dto.name.trim(),
            category: dto.category,
            language: lang,
            status,
            currentVersion: 1,
            createdByUserId: actorUserId,
          },
        });
        const ver = await tx.messageTemplateVersion.create({
          data: {
            organizationId,
            templateId: tpl.id,
            versionNumber: 1,
            bodyText: dto.bodyText,
            variableKeysJson: JSON.stringify(variableKeys),
            isApproved: approved,
            approvedByUserId: approved ? actorUserId : null,
            approvedAt: approved ? new Date() : null,
          },
        });
        return { template: tpl, latestVersion: ver };
      }

      const nextVer = existing.currentVersion + 1;
      const tpl = await tx.messageTemplate.update({
        where: { id: existing.id },
        data: {
          name: dto.name.trim(),
          category: dto.category,
          status: approved ? 'APPROVED' : status,
          currentVersion: nextVer,
        },
      });
      const ver = await tx.messageTemplateVersion.create({
        data: {
          organizationId,
          templateId: tpl.id,
          versionNumber: nextVer,
          bodyText: dto.bodyText,
          variableKeysJson: JSON.stringify(variableKeys),
          isApproved: approved,
          approvedByUserId: approved ? actorUserId : null,
          approvedAt: approved ? new Date() : null,
        },
      });
      return { template: tpl, latestVersion: ver };
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_TEMPLATE_UPSERTED',
      resourceType: 'MESSAGE_TEMPLATE',
      resourceId: saved.template.id,
      metadata: {
        code: saved.template.code,
        version: saved.latestVersion.versionNumber,
        approved,
      },
    });

    return saved;
  }

  async approveTemplate(organizationId: string, actorUserId: string, templateId: string) {
    const tpl = await this.prisma.messageTemplate.findFirst({
      where: { id: templateId, organizationId },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    if (!tpl || tpl.versions.length === 0) {
      throw new NotFoundException('Message template not found.');
    }

    const latest = tpl.versions[0];
    const [updatedTpl, updatedVer] = await this.prisma.$transaction([
      this.prisma.messageTemplate.update({
        where: { id: tpl.id },
        data: { status: 'APPROVED' },
      }),
      this.prisma.messageTemplateVersion.update({
        where: { id: latest.id },
        data: { isApproved: true, approvedByUserId: actorUserId, approvedAt: new Date() },
      }),
    ]);

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_TEMPLATE_APPROVED',
      resourceType: 'MESSAGE_TEMPLATE',
      resourceId: tpl.id,
      metadata: { code: tpl.code, version: latest.versionNumber },
    });

    return { template: updatedTpl, latestVersion: updatedVer };
  }

  async archiveTemplate(organizationId: string, actorUserId: string, templateId: string) {
    const tpl = await this.prisma.messageTemplate.findFirst({
      where: { id: templateId, organizationId },
    });
    if (!tpl) throw new NotFoundException('Message template not found.');
    return this.prisma.messageTemplate.update({
      where: { id: tpl.id },
      data: { status: 'ARCHIVED' },
    });
  }

  // ---------- WACRM DATABASE-BACKED QUICK REPLIES ----------

  async listQuickReplies(organizationId: string) {
    const count = await this.prisma.commQuickReply.count({ where: { organizationId } });
    if (count === 0) {
      await this.prisma.commQuickReply.createMany({
        data: DEFAULT_GYM_QUICK_REPLIES.map((r) => ({ ...r, organizationId })),
        skipDuplicates: true,
      });
    }
    return this.prisma.commQuickReply.findMany({
      where: { organizationId },
      orderBy: [{ isSystem: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async createQuickReply(
    organizationId: string,
    actorUserId: string,
    dto: CreateQuickReplyDto,
  ) {
    const raw = dto.shortcut.trim().toLowerCase().replace(/\s+/g, '-');
    const shortcut = raw.startsWith('/') ? raw : `/${raw}`;
    const saved = await this.prisma.commQuickReply.upsert({
      where: { organizationId_shortcut: { organizationId, shortcut } },
      update: {
        title: dto.title.trim(),
        category: dto.category ?? 'CUSTOM',
        contentText: dto.contentText.trim(),
      },
      create: {
        organizationId,
        shortcut,
        title: dto.title.trim(),
        category: dto.category ?? 'CUSTOM',
        contentText: dto.contentText.trim(),
        isSystem: false,
      },
    });
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_QUICK_REPLY_UPSERTED',
      resourceType: 'COMM_QUICK_REPLY',
      resourceId: saved.id,
      metadata: { shortcut: saved.shortcut },
    });
    return saved;
  }

  async deleteQuickReply(organizationId: string, actorUserId: string, replyId: string) {
    const existing = await this.prisma.commQuickReply.findFirst({
      where: { id: replyId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Quick reply not found.');
    }
    if (existing.isSystem) {
      throw new BadRequestException('Default gym starter quick replies cannot be deleted.');
    }
    await this.prisma.commQuickReply.delete({ where: { id: existing.id } });
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_QUICK_REPLY_DELETED',
      resourceType: 'COMM_QUICK_REPLY',
      resourceId: existing.id,
      metadata: { shortcut: existing.shortcut },
    });
    return { deleted: true, id: existing.id };
  }
}
