import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json, NextFunction, Request, Response } from 'express';
import * as path from 'path';
import { AppModule } from './app.module';
import { getJwtSecret } from './auth/auth.constants';
import { loadLocalEnv } from './auth/env-loader';

async function bootstrap() {
  loadLocalEnv();
  // Fail fast at boot if JWT_SECRET is missing or weak
  getJwtSecret();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  // Preserve the Express 4 query parsing used by existing owner and mobile callers.
  app.set('query parser', 'extended');

  const corsOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim())
    : [/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Forge-Media-Upload', 'X-Forge-Clerk-Token', 'Range'],
    exposedHeaders: ['Accept-Ranges', 'Content-Range'],
  });

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.setGlobalPrefix('api/v1');
  // Vision accepts up to 6,000,000 base64 characters. Keep the larger body
  // limit local to those two routes; other endpoints use Nest's default.
  //
  // The route-scoped parser is wrapped in an anonymous function on purpose:
  // Nest's Express adapter skips registering its global JSON parser when a
  // middleware literally named "jsonParser" is already mounted, which would
  // leave every other POST route with an empty body. The wrapper keeps the
  // global parser registered while these two routes still accept 6 MB.
  const scanJsonParser = json({ limit: '6mb' });
  app.use(
    ['/api/v1/learn/scan/label', '/api/v1/learn/scan/photo'],
    (req: Request, res: Response, next: NextFunction) => scanJsonParser(req, res, next),
  );
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Serve local Exercise Library videos and gymasset graphics for dev/LAN streaming
  app.useStaticAssets(
    path.resolve(process.cwd(), '../Gym exercise  copy/Exercise Library'),
    { prefix: '/media/exercises/' },
  );
  app.useStaticAssets(path.resolve(process.cwd(), '../gymasset copy'), {
    prefix: '/media/assets/',
  });

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`Forge Fitness API running on http://localhost:${port}/api/v1`);
}
bootstrap();
