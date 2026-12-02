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
