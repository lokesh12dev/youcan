import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';
export const PHASE2_ONLY_KEY = 'phase2Only';
export const OWNER_CONSOLE_ONLY_KEY = 'ownerConsoleOnly';
export const RATE_LIMIT_KEY = 'rateLimit';

export interface RateLimitOptions {
  maxRequests: number;
  windowSeconds: number;
}

export interface AuthenticatedUser {
  userId: string;
  role: string;
  email: string | null;
  name: string;
  authSource?: 'clerk';
  authSessionId?: string;
  authIssuedAt?: number;
}

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const Roles = (...roles: Array<'CLIENT' | 'TRAINER' | 'OWNER'>) =>
  SetMetadata(ROLES_KEY, roles);

export const Phase2Only = () => SetMetadata(PHASE2_ONLY_KEY, true);

export const OwnerConsoleOnly = () => SetMetadata(OWNER_CONSOLE_ONLY_KEY, true);

export const RateLimit = (maxRequests: number, windowSeconds: number) =>
  SetMetadata(RATE_LIMIT_KEY, { maxRequests, windowSeconds } satisfies RateLimitOptions);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    return request.user;
  },
);
