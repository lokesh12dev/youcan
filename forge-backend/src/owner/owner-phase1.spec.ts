import * as crypto from 'crypto';
import { OrgRoleKey } from '@prisma/client';
import { redactSensitiveData } from '../common/logging/pii-redactor';
import { MockMessagingProvider } from './messaging/mock-messaging.provider';
import { verifyOpenWaWebhookSignature } from './messaging/messaging-provider.port';
import { OpenWaProviderAdapter } from './messaging/openwa-provider.adapter';
import {
  ALL_ORG_ROLES,
  evaluateEffectivePermissions,
  ROLE_PERMISSION_MATRIX,
} from './rbac/permissions';

describe('Owner Phase 1 RBAC, Redactor & Messaging Boundary Unit Tests', () => {
  it('defines permissions across all 9 canonical roles and protects privacy/accounting', () => {
    expect(ALL_ORG_ROLES).toHaveLength(9);
    expect(ROLE_PERMISSION_MATRIX.MEMBER).toEqual([]);
    expect(ROLE_PERMISSION_MATRIX.TRAINER).not.toContain('ACCOUNTING_READ');
    expect(ROLE_PERMISSION_MATRIX.TRAINER).not.toContain('ROLE_ASSIGN');
    expect(ROLE_PERMISSION_MATRIX.AUDITOR).toContain('AUDIT_READ');
    expect(ROLE_PERMISSION_MATRIX.AUDITOR).not.toContain('ACCOUNTING_WRITE');

    const combined = evaluateEffectivePermissions([
      OrgRoleKey.TRAINER,
      OrgRoleKey.INVENTORY_MANAGER,
    ]);
    expect(combined).toContain('INVENTORY_WRITE');
    expect(combined).not.toContain('ACCOUNTING_READ');
  });

  it('redacts sensitive secrets, tokens, and tax/bank keys safely', () => {
    const input = {
      branchName: 'Adyar',
      jwtSecret: 'super-secret-value',
      apiKey: 'openwa-key-123',
      nested: {
        pan: 'ABCDE1234F',
        gstin: '33ABCDE1234F1Z5',
        safeCount: 5,
      },
    };
    const out = redactSensitiveData(input);
    expect(out.branchName).toBe('Adyar');
    expect(out.jwtSecret).toBe('[REDACTED]');
    expect(out.apiKey).toBe('[REDACTED]');
    expect(out.nested.pan).toBe('[REDACTED]');
    expect(out.nested.gstin).toBe('[REDACTED]');
    expect(out.nested.safeCount).toBe(5);
  });

  it('verifies OpenWA HMAC-SHA256 webhook signatures in constant time', () => {
    const payload = JSON.stringify({ event: 'message.received', id: 'm1' });
    const secret = 'test-webhook-secret';
    const digest = crypto.createHmac('sha256', secret).update(payload).digest('hex');

    expect(verifyOpenWaWebhookSignature(payload, secret, `sha256=${digest}`)).toBe(
      true,
    );
    expect(verifyOpenWaWebhookSignature(payload, secret, 'sha256=deadbeef')).toBe(
      false,
    );
    expect(verifyOpenWaWebhookSignature(payload, secret, undefined)).toBe(false);
  });

  it('enforces MockMessagingProvider pause, opt-out, consent, and OpenWA Phase 1 live block', async () => {
    const mock = new MockMessagingProvider();
    const pausedRes = await mock.sendMessage({
      organizationId: 'org1',
      branchId: 'br1',
      channel: 'WHATSAPP_OPENWA',
      recipientAddress: '+919840000001',
      bodyText: 'Hi',
      idempotencyKey: 'k1',
      hasExplicitConsent: true,
      isOptedOut: false,
      messagingPaused: true,
    });
    expect(pausedRes.accepted).toBe(false);
    expect(pausedRes.deliveryState).toBe('BLOCKED_PAUSED');

    const optOutRes = await mock.sendMessage({
      organizationId: 'org1',
      branchId: 'br1',
      channel: 'WHATSAPP_OPENWA',
      recipientAddress: '+919840000001',
      bodyText: 'Hi',
      idempotencyKey: 'k2',
      hasExplicitConsent: true,
      isOptedOut: true,
      messagingPaused: false,
    });
    expect(optOutRes.accepted).toBe(false);
    expect(optOutRes.deliveryState).toBe('BLOCKED_OPTOUT');

    const okRes = await mock.sendMessage({
      organizationId: 'org1',
      branchId: 'br1',
      channel: 'WHATSAPP_OPENWA',
      recipientAddress: '+919840000001',
      bodyText: 'Welcome',
      idempotencyKey: 'k3',
      hasExplicitConsent: true,
      isOptedOut: false,
      messagingPaused: false,
    });
    expect(okRes.accepted).toBe(true);
    expect(okRes.deliveryState).toBe('MOCK_DELIVERED');

    const oldFlag = process.env.ENABLE_OPENWA_LIVE;
    process.env.ENABLE_OPENWA_LIVE = 'false';
    const adapter = new OpenWaProviderAdapter();
    const liveAttempt = await adapter.sendMessage({
      organizationId: 'org1',
      branchId: 'br1',
      channel: 'WHATSAPP_OPENWA',
      recipientAddress: '+919840000001',
      bodyText: 'Hi',
      idempotencyKey: 'k4',
      hasExplicitConsent: true,
      isOptedOut: false,
      messagingPaused: false,
    });
    expect(liveAttempt.accepted).toBe(false);
    expect(liveAttempt.deliveryState).toBe('BLOCKED_LIVE_DISABLED');
    process.env.ENABLE_OPENWA_LIVE = oldFlag;
  });
});
