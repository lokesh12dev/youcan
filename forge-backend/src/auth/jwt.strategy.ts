import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';
import { getJwtSecret } from './auth.constants';

export interface JwtPayload {
  sub: string;
  role: string;
  tv: number;
  exp?: number;
  iat?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(),
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload?.sub) {
      throw new UnauthorizedException('Invalid token payload.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        role: true,
        email: true,
        name: true,
        tokenVersion: true,
      },
    });

    if (!user || user.tokenVersion !== payload.tv) {
      throw new UnauthorizedException('Session expired or revoked.');
    }

    return {
      userId: user.id,
      role: user.role,
      email: user.email,
      name: user.name,
      authIssuedAt: payload.iat,
    };
  }
}
