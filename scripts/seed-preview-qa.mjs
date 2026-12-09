/**
 * Idempotent QA account seeding for the local preview database.
 *
 * Creates synthetic, clearly-labelled accounts for every YOUCAN role so the
 * Client, Trainer and Owner products can be exercised through real backend
 * authentication and authorization. Never touches forge_dev or production.
 *
 * Usage:
 *   DATABASE_URL=postgresql://...@127.0.0.1:5432/forge_preview node scripts/seed-preview-qa.mjs
 *
 * Credentials: QA_PASSWORD from the environment, or the value stored in
 * scripts/.env.qa.local (created on first run, git-ignored).
 */
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { PrismaClient } = require(path.resolve('forge-backend/node_modules/@prisma/client'));
const bcrypt = require(path.resolve('forge-backend/node_modules/bcryptjs'));

const dbUrl = process.env.DATABASE_URL || '';
if (!/forge_preview|forge_test/.test(dbUrl)) {
  console.error(`Refusing to seed preview QA outside forge_preview/forge_test (got: ${dbUrl.replace(/:\/\/[^@]*@/, '://***@')})`);
  process.exit(1);
}

const credsFile = path.resolve('scripts/.env.qa.local');
function resolvePassword() {
  if (process.env.QA_PASSWORD) return process.env.QA_PASSWORD;
  if (fs.existsSync(credsFile)) {
    const match = fs.readFileSync(credsFile, 'utf8').match(/^QA_PASSWORD=(.+)$/m);
    if (match) return match[1].trim();
  }
  const generated = `YoucanQA!${randomBytes(9).toString('base64url')}`;
  fs.writeFileSync(credsFile, `QA_PASSWORD=${generated}\n`, { mode: 0o600 });
  return generated;
}

const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
const password = resolvePassword();
const passwordHash = await bcrypt.hash(password, 10);

const ACCOUNTS = [
  { key: 'client', email: 'client.qa@youcan.local', name: 'QA Client (Independent)', role: 'CLIENT', orgRole: null, onboarded: true },
  { key: 'member', email: 'member.qa@youcan.local', name: 'QA Gym Member', role: 'CLIENT', orgRole: 'MEMBER', onboarded: true },
  { key: 'trainer', email: 'trainer.qa@youcan.local', name: 'QA Trainer', role: 'TRAINER', orgRole: 'TRAINER', onboarded: true },
  { key: 'owner', email: 'owner.qa@youcan.local', name: 'QA Owner', role: 'OWNER', orgRole: 'OWNER', onboarded: true },
  { key: 'reception', email: 'reception.qa@youcan.local', name: 'QA Reception', role: 'CLIENT', orgRole: 'SALES_RECEPTION', onboarded: true },
  { key: 'accountant', email: 'accountant.qa@youcan.local', name: 'QA Accountant', role: 'CLIENT', orgRole: 'ACCOUNTANT', onboarded: true },
  { key: 'inventory', email: 'inventory.qa@youcan.local', name: 'QA Inventory Manager', role: 'CLIENT', orgRole: 'INVENTORY_MANAGER', onboarded: true },
  { key: 'hr', email: 'hr.qa@youcan.local', name: 'QA HR Manager', role: 'CLIENT', orgRole: 'HR_MANAGER', onboarded: true },
  { key: 'branch', email: 'branch.qa@youcan.local', name: 'QA Branch Manager', role: 'CLIENT', orgRole: 'BRANCH_MANAGER', onboarded: true },
  { key: 'auditor', email: 'auditor.qa@youcan.local', name: 'QA Auditor', role: 'CLIENT', orgRole: 'AUDITOR', onboarded: true },
];

async function main() {
  const org = await prisma.organization.findFirst({ orderBy: { createdAt: 'asc' } });
  if (!org) throw new Error('No organization found. Run the backend seed first.');
  const branches = await prisma.branch.findMany({ where: { organizationId: org.id }, orderBy: { code: 'asc' } });
  if (!branches.length) throw new Error('No branches found. Run the backend seed first.');
  const gym = await prisma.gym.findFirst({ orderBy: { createdAt: 'asc' } });

  const users = {};
  for (const a of ACCOUNTS) {
    users[a.key] = await prisma.user.upsert({
      where: { email: a.email },
      update: { name: a.name, role: a.role, passwordHash, onboardingCompleted: a.onboarded },
      create: {
        email: a.email,
        name: a.name,
        role: a.role,
        passwordHash,
        onboardingCompleted: a.onboarded,
        activeGymId: gym?.id ?? null,
      },
    });
  }

  for (const a of ACCOUNTS) {
    if (!a.orgRole) continue;
    const membership = await prisma.orgMembership.upsert({
      where: { organizationId_userId_role: { organizationId: org.id, userId: users[a.key].id, role: a.orgRole } },
      update: { isActive: true, revokedAt: null, scopeMode: 'SELECTED_BRANCHES' },
      create: {
        organizationId: org.id,
        userId: users[a.key].id,
        role: a.orgRole,
        scopeMode: 'SELECTED_BRANCHES',
        assignedByUserId: users.owner.id,
      },
    });
    for (const branch of branches) {
      await prisma.orgMembershipBranchScope.upsert({
        where: { membershipId_branchId: { membershipId: membership.id, branchId: branch.id } },
        update: {},
        create: { membershipId: membership.id, branchId: branch.id },
      });
    }
  }

  if (gym) {
    await prisma.gymMembership.upsert({
      where: { userId_gymId: { userId: users.member.id, gymId: gym.id } },
      update: { status: 'ACTIVE', trainerId: users.trainer.id },
      create: {
        userId: users.member.id,
        gymId: gym.id,
        trainerId: users.trainer.id,
        status: 'ACTIVE',
        planName: 'QA Monthly Membership',
        monthlyFeeInr: 1500,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });
  }

  console.log('\nYOUCAN preview QA accounts (password file: scripts/.env.qa.local)\n');
  for (const a of ACCOUNTS) {
    console.log(`  ${a.key.padEnd(11)} ${a.email.padEnd(28)} ${a.orgRole ?? 'independent'}`);
  }
  console.log(`\nOrganization: ${org.name} (${org.slug})`);
  console.log('Sign in with the QA password from scripts/.env.qa.local (git-ignored).\n');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
