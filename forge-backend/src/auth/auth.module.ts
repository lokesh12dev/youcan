import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { getJwtSecret } from './auth.constants';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { ClerkDevController } from './clerk/clerk-dev.controller';
import { ClerkDevProvider } from './clerk/clerk-dev.provider';
import { ClerkDevService } from './clerk/clerk-dev.service';
import { JwtStrategy } from './jwt.strategy';

@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: getJwtSecret(),
        signOptions: { expiresIn: '7d' },
      }),
    }),
  ],
  controllers: [AuthController, ClerkDevController],
  providers: [AuthService, JwtStrategy, ClerkDevProvider, ClerkDevService],
  exports: [AuthService, JwtModule, ClerkDevService],
})
export class AuthModule {}
