/**
 * Creates the first administrator on a fresh production database, without the demo users and shared password that
 * seed.ts adds. Runs at the end of `pnpm build:api`, so on a host without a shell (Hostinger) setting the ADMIN_*
 * variables and redeploying is enough:
 *   ADMIN_PASSWORD     required, at least 12 characters; nothing happens when it is empty
 *   ADMIN_EMPLOYEE_ID  default ADM001
 *   ADMIN_NAME         default System Admin
 * Does nothing if a user with that employee ID already exists, so it is safe on every deploy and never resets a
 * password. Remove ADMIN_PASSWORD from the environment once you have logged in.
 */
import { PrismaClient } from '@prisma/client';
import { existsSync } from 'fs';
try { if (!process.env.DATABASE_URL && existsSync('.env')) (process as unknown as { loadEnvFile: (p: string) => void }).loadEnvFile('.env'); } catch {}
import argon2 from 'argon2';

async function main() {
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!password) { console.log('[create-admin] ADMIN_PASSWORD not set — skipping'); return; }
  if (password.length < 12) throw new Error('[create-admin] ADMIN_PASSWORD must be at least 12 characters');
  const employeeId = process.env.ADMIN_EMPLOYEE_ID || 'ADM001';
  const prisma = new PrismaClient();
  try {
    if (await prisma.user.findUnique({ where: { employeeId } })) { console.log(`[create-admin] ${employeeId} already exists — leaving it alone`); return; }
    const site = await prisma.site.upsert({ where: { name: 'Main Site' }, update: {}, create: { name: 'Main Site' } });
    await prisma.user.create({ data: { employeeId, name: process.env.ADMIN_NAME || 'System Admin', role: 'ADMIN', passwordHash: await argon2.hash(password), siteId: site.id } });
    console.log(`[create-admin] Created administrator ${employeeId}`);
  } finally { await prisma.$disconnect(); }
}
main().catch((e) => { console.error(e); process.exit(1); });
