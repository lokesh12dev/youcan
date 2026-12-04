import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import { getJwtSecret } from '../../auth/auth.constants';

export interface DecodedMetaSignedRequest {
  user_id?: string;
  algorithm?: string;
  issued_at?: number;
  [key: string]: unknown;
}

/**
 * Authenticated AES-256-GCM encryption & Meta signed_request verification utility.
 * Supports key version prefixes (`v1:...`) for controlled rotation. Never returns or logs raw secrets.
 */
@Injectable()
export class InstagramTokenCryptoService {
  private deriveKey(version = 1): Buffer {
    const specificEnv =
      version === 1
        ? process.env.META_TOKEN_ENCRYPTION_KEY?.trim()
        : process.env[`META_TOKEN_ENCRYPTION_KEY_V${version}`]?.trim();
    const rawSecret = specificEnv || `${getJwtSecret()}:forge-meta-token-v${version}`;
    return crypto.createHash('sha256').update(rawSecret, 'utf8').digest();
  }

  getCurrentKeyVersion(): number {
    const v = Number.parseInt(process.env.META_TOKEN_KEY_VERSION || '1', 10);
    return Number.isFinite(v) && v >= 1 ? v : 1;
  }

  encryptSecret(plaintext: string, version = this.getCurrentKeyVersion()): string {
    const clean = (plaintext || '').trim();
    if (!clean) {
      throw new Error('Cannot encrypt an empty Meta credential.');
    }
    const key = this.deriveKey(version);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v${version}:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  decryptSecret(ciphertextPayload: string): string {
    const parts = (ciphertextPayload || '').split(':');
    if (parts.length !== 4 || !parts[0].startsWith('v')) {
      throw new Error('Malformed encrypted token payload.');
    }
    const version = Number.parseInt(parts[0].slice(1), 10);
    if (!Number.isFinite(version) || version < 1) {
      throw new Error('Unsupported token key version.');
    }
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const data = Buffer.from(parts[3], 'base64');
    const key = this.deriveKey(version);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  }

  hashToken(rawValue: string): string {
    return crypto.createHash('sha256').update(rawValue, 'utf8').digest('hex');
  }

  generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
    return { codeVerifier: verifier, codeChallenge: challenge };
  }

  /**
   * Constant-time verification of Meta `X-Hub-Signature-256: sha256=<hex>` against HTTP rawBody.
   */
  verifyXHubSignature256(
    rawBody: string | Buffer,
    signatureHeader: string | undefined,
    appSecret: string,
  ): boolean {
    if (!appSecret || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
      return false;
    }
    const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
    const providedHex = signatureHeader.slice('sha256='.length).trim().toLowerCase();
    if (expectedHex.length !== providedHex.length) {
      return false;
    }
    return crypto.timingSafeEqual(
      Buffer.from(expectedHex, 'utf8'),
      Buffer.from(providedHex, 'utf8'),
    );
  }

  /**
   * Verifies & parses Meta's signed_request (`<b64urlSig>.<b64urlJsonPayload>`) for Data Deletion & Deauthorization callbacks.
   */
  verifyAndDecodeMetaSignedRequest(
    signedRequest: string,
    appSecret: string,
  ): DecodedMetaSignedRequest | null {
    if (typeof signedRequest !== 'string' || !appSecret || signedRequest.length > 8192) {
      return null;
    }
    const [encodedSig, payload, ...extra] = signedRequest.split('.');
    if (!encodedSig || !payload || extra.length || !/^[A-Za-z0-9_-]+$/.test(encodedSig) ||
        !/^[A-Za-z0-9_-]+$/.test(payload)) {
      return null;
    }

    const sig = Buffer.from(this.normalizeBase64Url(encodedSig), 'base64');
    const expectedSig = crypto.createHmac('sha256', appSecret).update(payload, 'utf8').digest();
    if (sig.length !== expectedSig.length || !crypto.timingSafeEqual(sig, expectedSig)) {
      return null;
    }
    try {
      const jsonStr = Buffer.from(this.normalizeBase64Url(payload), 'base64').toString('utf8');
      const parsed = JSON.parse(jsonStr) as DecodedMetaSignedRequest;
      if (parsed?.algorithm !== 'HMAC-SHA256' || typeof parsed.user_id !== 'string' ||
          !/^[A-Za-z0-9_-]{1,160}$/.test(parsed.user_id)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private normalizeBase64Url(input: string): string {
    const b64 = input.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4;
    return pad === 0 ? b64 : `${b64}${'='.repeat(4 - pad)}`;
  }

  redactTokensInText(text: string): string {
    return (text || '')
      .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer <REDACTED>')
      .replace(/(access_token|client_secret|app_secret)=[^&\s]+/gi, '$1=<REDACTED>')
      .replace(/EAA[A-Za-z0-9]{16,}|IGA[A-Za-z0-9._\-]{16,}/g, '<TOKEN_REDACTED>');
  }
}
