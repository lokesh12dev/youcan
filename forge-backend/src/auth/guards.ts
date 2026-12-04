import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { ClerkDevService, clerkAuthorizationToken } from './clerk/clerk-dev.service';
import { isOwnerConsoleEnabled, isPhase2Enabled } from './auth.constants';
import {
  AuthenticatedUser,
  IS_PUBLIC_KEY,
  OWNER_CONSOLE_ONLY_KEY,
  PHASE2_ONLY_KEY,
  RATE_LIMIT_KEY,
  RateLimitOptions,
  ROLES_KEY,
} from './decorators';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector, private readonly clerk: ClerkDevService) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const authorization = request.headers.authorization;
    if (authorization && /^Clerk(?:\s|$)/i.test(authorization)) {
      const token = clerkAuthorizationToken(authorization);
      if (!token) throw new UnauthorizedException('Invalid Clerk authorization.');
      return this.clerk.authenticate(token).then((user) => {
        request.user = user;
        return true;
      });
    }
    return super.canActivate(context);
  }
}

@Injectable()
export class PilotFeatureGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const phase2Only = this.reflector.getAllAndOverride<boolean>(PHASE2_ONLY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (phase2Only && !isPhase2Enabled()) {
      throw new ForbiddenException(
        'Coaching and gym management workspaces are disabled during the individual-user pilot.',
      );
    }
    const ownerOnly = this.reflector.getAllAndOverride<boolean>(
      OWNER_CONSOLE_ONLY_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (ownerOnly && !isOwnerConsoleEnabled()) {
      throw new ForbiddenException(
        'Owner console workspaces are disabled under current feature flags.',
      );
    }
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }
    const req = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    if (!req.user || !requiredRoles.includes(req.user.role)) {
      throw new ForbiddenException('Insufficient role permissions.');
    }
    return true;
  }
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly reflector: Reflector) {}

  reset(): void {
    this.hits.clear();
  }

  canActivate(context: ExecutionContext): boolean {
    const opts = this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!opts) {
      return true;
    }

    const req = context.switchToHttp().getRequest<{ ip?: string; route?: { path?: string }; method?: string }>();
    const ip = req.ip || 'unknown';
    const route = `${req.method || 'GET'}:${req.route?.path || 'unknown'}`;
    const key = `${ip}:${route}`;
    const now = Date.now();
    const cutoff = now - opts.windowSeconds * 1000;

    const recent = (this.hits.get(key) || []).filter((ts) => ts > cutoff);
    if (recent.length >= opts.maxRequests) {
      throw new HttpException(
        'Too many requests. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }
}
