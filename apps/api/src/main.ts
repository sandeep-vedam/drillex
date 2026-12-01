import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { AppModule } from './app.module';

function assertProdConfig() {
  if (process.env.NODE_ENV !== 'production') return;
  const weak = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'].filter((k) => !process.env[k] || process.env[k]!.length < 32 || process.env[k]!.startsWith('change-me'));
  if (weak.length) throw new Error(`Refusing to start: weak/missing secrets ${weak.join(', ')} (need ≥32 random chars)`);
  if (process.env.CRON_MODE === 'external' && !process.env.CRON_SECRET) console.warn('[config] CRON_MODE=external but CRON_SECRET is empty — scheduled jobs will never run');
  if (process.env.STORAGE_DRIVER !== 's3') console.warn('[config] STORAGE_DRIVER is not s3 — local disk storage is not suitable for production');
}

async function bootstrap() {
  assertProdConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: true, rawBody: false });
  app.useBodyParser('json', { limit: '12mb' });
  // Behind a reverse proxy (Hostinger, nginx) every request arrives from the proxy's address, so the per-IP login
  // limit would be shared by all users. TRUST_PROXY=1 takes the client IP from X-Forwarded-For (one proxy hop).
  // Leave it unset when the API is reachable directly, or clients could fake their IP.
  if (process.env.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // `||` not `??`: the .env template ships `UPLOAD_DIR=` (empty), which must fall back too — an empty root crashed startup.
  app.useStaticAssets(process.env.UPLOAD_DIR || join(process.cwd(), 'uploads'), { prefix: '/uploads/' });
  const origins = process.env.CORS_ORIGINS?.split(',').map((o) => o.trim()).filter(Boolean);
  app.enableCors({ origin: origins?.length ? origins : true, credentials: true });
  app.enableShutdownHooks();
  app.setGlobalPrefix('api/v1');
  const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Drillex Ops API').setVersion('0.1').addBearerAuth().build());
  SwaggerModule.setup('api/docs', app, doc);
  await app.listen(process.env.PORT ?? 4000);
  console.log(`API on http://localhost:${process.env.PORT ?? 4000}/api/v1  (docs: /api/docs)`);
}
bootstrap();
