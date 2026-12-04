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
  const ownerEmail = `owner_p5qa_${ts}@forge.test`;
  const memberEmail = `member_p5qa_${ts}@forge.test`;

  await Promise.all([
    prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: pwHash,
        name: 'Vikram P5 QA Owner',
        role: 'OWNER',
      },
    }),
    prisma.user.create({
      data: {
        email: memberEmail,
        passwordHash: pwHash,
        name: 'Priya P5 QA Member',
        role: 'CLIENT',
      },
    }),
  ]);

  const loginRes = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: ownerEmail, password: 'ForgeStrong#123' }),
  });
  assert.equal(loginRes.status, 201, `Owner QA login failed on ${apiBase}`);
  const { accessToken } = await loginRes.json();

  const orgRes = await fetch(`${apiBase}/owner/organizations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      name: `FORGE CRM QA ${ts}`,
      legalBusinessName: `FORGE CRM QA Pvt Ltd ${ts}`,
      initialBranchCode: 'ADY5',
      initialBranchName: 'Adyar Flagship',
      fiscalYearStartMonth: 4,
    }),
  });
  assert.equal(orgRes.status, 201, `Org creation failed on ${apiBase}`);
  const orgBody = await orgRes.json();

  console.log(
    JSON.stringify({
      ownerEmail,
      memberEmail,
      orgId: orgBody.organization.id,
      entityId: orgBody.legalEntity.id,
      branchId: orgBody.branch.id,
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
