import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { PrismaClient } = require(path.resolve('forge-backend/node_modules/@prisma/client'));
const bcrypt = require(path.resolve('forge-backend/node_modules/bcryptjs'));

const dbUrl = process.env.DATABASE_URL || '';
assert(dbUrl.includes('forge_test'), `Refusing to seed QA outside forge_test (got: ${dbUrl})`);
const apiBase = (process.env.API_URL || 'http://127.0.0.1:3045/api/v1').replace(/\/+$/, '');

const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

async function main() {
  const ts = Date.now();
  const pwHash = await bcrypt.hash('ForgeStrong#123', 10);
  const ownerEmail = `owner_p6qa_${ts}@forge.test`;
  const memberEmail = `member_p6qa_${ts}@forge.test`;

  await Promise.all([
    prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: pwHash,
        name: 'Vikram P6 QA Owner',
        role: 'OWNER',
      },
    }),
    prisma.user.create({
      data: {
        email: memberEmail,
        passwordHash: pwHash,
        name: 'Priya P6 QA Member',
        role: 'CLIENT',
      },
    }),
  ]);

  const loginRes = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: ownerEmail, password: 'ForgeStrong#123' }),
  });
  assert.equal(loginRes.status, 201, `Owner P6 QA login failed on ${apiBase}`);
  const { accessToken } = await loginRes.json();

  const orgRes = await fetch(`${apiBase}/owner/organizations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      name: `FORGE Comms QA ${ts}`,
      legalBusinessName: `FORGE Comms QA Pvt Ltd ${ts}`,
      initialBranchCode: 'ADY6',
      initialBranchName: 'Adyar Comms Flagship',
      fiscalYearStartMonth: 4,
    }),
  });
  assert.equal(orgRes.status, 201, `Org creation failed on ${apiBase}`);
  const orgBody = await orgRes.json();
  const orgId = orgBody.organization.id;
  const entityId = orgBody.legalEntity.id;
  const branchId = orgBody.branch.id;

  // Disable quiet hours cleanly in QA org so campaign/reminder jobs execute predictably at any hour
  await fetch(`${apiBase}/owner/organizations/${orgId}/communication/policy`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ quietHoursEnabled: false }),
  });

  // Seed a privacy @lid prospect + a secondary customer + invoice & plan so Inbox & Sales Send to WhatsApp are rich out of the box
  const planRes = await fetch(`${apiBase}/owner/organizations/${orgId}/finance/membership-plans`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      legalEntityId: entityId,
      branchId,
      code: 'GOLD3M_QA',
      name: '3-Month Gold Membership',
      planKind: 'QUARTERLY',
      durationDays: 90,
      durationMonths: 3,
      pricePaiseStr: '600000',
      registrationFeePaiseStr: '0',
      taxMode: 'NONE',
      recognitionPolicy: 'MONTHLY_PRORATED',
    }),
  });
  assert.equal(planRes.status, 201, 'Seed 3-Month plan failed');

  console.log(
    JSON.stringify({
      ownerEmail,
      memberEmail,
      orgId,
      entityId,
      branchId,
    }),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
