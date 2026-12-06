export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      'JWT_SECRET environment variable must be set and at least 16 characters long.',
    );
  }
  return secret;
}

export function isPhase2Enabled(): boolean {
  return process.env.ENABLE_PHASE2_WORKSPACES === 'true';
}

export function isOwnerConsoleEnabled(): boolean {
  return isPhase2Enabled() && process.env.ENABLE_OWNER_CONSOLE === 'true';
}

export function isOpenWaLiveEnabled(): boolean {
  return isOwnerConsoleEnabled() && process.env.ENABLE_OPENWA_LIVE === 'true';
}

export function isInstagramLiveEnabled(): boolean {
  return isOwnerConsoleEnabled() && process.env.ENABLE_INSTAGRAM_LIVE === 'true';
}

export function isClerkAuthEnabled(): boolean {
  return process.env.ENABLE_CLERK_AUTH === 'true';
}

export function isCloudinaryUploadsEnabled(): boolean {
  return process.env.ENABLE_CLOUDINARY_UPLOADS === 'true';
}

export interface ClerkRuntimeConfig {
  enabled: boolean;
  publishableKey: string;
  secretKey: string;
  webhookSigningSecret: string;
  issuer: string;
  authorizedParties: string[];
  jwksUrl: string;
  jwtKey: string;
}

export function getClerkConfig(): ClerkRuntimeConfig {
  const authorizedParties = (process.env.CLERK_AUTHORIZED_PARTIES || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    enabled: isClerkAuthEnabled(),
    publishableKey: (process.env.CLERK_PUBLISHABLE_KEY || '').trim(),
    secretKey: (process.env.CLERK_SECRET_KEY || '').trim(),
    webhookSigningSecret: (process.env.CLERK_WEBHOOK_SIGNING_SECRET || '').trim(),
    issuer: (process.env.CLERK_ISSUER || '').trim(),
    authorizedParties,
    jwksUrl: (process.env.CLERK_JWKS_URL || '').trim(),
    jwtKey: (process.env.CLERK_JWT_KEY || '').trim(),
  };
}

export interface CloudinaryRuntimeConfig {
  enabled: boolean;
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  uploadPresetPublic: string;
  uploadPresetPrivate: string;
}

export function getCloudinaryConfig(): CloudinaryRuntimeConfig {
  return {
    enabled: isCloudinaryUploadsEnabled(),
    cloudName: (
      process.env.CLOUDINARY_CLOUD_NAME || 'c-afa9046b1abc4a383e94d0fe0c500b'
    ).trim(),
    apiKey: (process.env.CLOUDINARY_API_KEY || '').trim(),
    apiSecret: (process.env.CLOUDINARY_API_SECRET || '').trim(),
    uploadPresetPublic: (process.env.CLOUDINARY_UPLOAD_PRESET_PUBLIC || '').trim(),
    uploadPresetPrivate: (process.env.CLOUDINARY_UPLOAD_PRESET_PRIVATE || '').trim(),
  };
}

