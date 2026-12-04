import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/Users/m.lokesh/.npm/_npx/fd3bca3c548369c0/node_modules/playwright');

const WEB_URL = process.env.WEB_URL || 'http://127.0.0.1:3046';
const EMAIL = process.env.PW_EMAIL;
const PASSWORD = process.env.PW_PASSWORD || 'ForgeStrong#123';
const MEMBER_EMAIL = process.env.PW_MEMBER_EMAIL || '';
const SHOTS_DIR =
  process.env.SHOTS_DIR ||
  '/Users/m.lokesh/.gemini/antigravity/brain/5a4cf187-f6ab-434a-a14e-48dca6de4c6f/shots';
const STATE_OUT =
  process.env.PHASE5_STATE_OUT ||
  '/Users/m.lokesh/.gemini/antigravity/brain/5a4cf187-f6ab-434a-a14e-48dca6de4c6f/scratch/phase5_ui_state.json';

assert(EMAIL, 'PW_EMAIL env var is required');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

async function shot(page, filename) {
  const full = path.join(SHOTS_DIR, filename);
  await page.waitForTimeout(350);
  await page.screenshot({ path: full, fullPage: true });
  return full;
}

async function selectOptionContaining(selectLocator, needle) {
  const val = await selectLocator.evaluate((el, sub) => {
    const opt = Array.from(el.options).find((o) => o.text.includes(sub));
    return opt ? opt.value : '';
  }, needle);
  assert(val, `Could not find option containing "${needle}"`);
  await selectLocator.selectOption(val);
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      '/Users/m.lokesh/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell',
    args: ['--disable-gpu', '--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 920 },
    acceptDownloads: true,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const http5xx = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('response', (res) => {
    if (res.status() >= 500) http5xx.push(`${res.status()} ${res.url()}`);
  });

  // 1. Login + CSRF + Session Cookie Hygiene
  await page.goto(`${WEB_URL}/login`, { waitUntil: 'networkidle' });
  await page.getByPlaceholder('owner@forgefitness.app').fill(EMAIL);
  await page.getByPlaceholder('Enter password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign In to Owner Console' }).click();
  await page.waitForURL('**/owner/overview', { timeout: 15000 });
  await page.waitForLoadState('networkidle');

  const cookies = await context.cookies();
  const sessionCookie = cookies.find((c) => c.name === 'forge_owner_session');
  assert(sessionCookie && sessionCookie.httpOnly, 'HttpOnly forge_owner_session required');

  const secRes = await page.evaluate(async () => {
    const noCsrf = await fetch('/api/proxy/owner/context', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return { noCsrfStatus: noCsrf.status };
  });
  assert.equal(secRes.noCsrfStatus, 403, 'BFF POST without X-Forge-CSRF must fail closed with 403');
  consoleErrors.length = 0;

  // Verify updated OwnerShell subtitle & live CRM sidebar link
  await page.getByText('Business OS • Phase 5 CRM').first().waitFor({ state: 'visible', timeout: 10000 });

  // 2. Initialize Standard Gym COA
  await page.goto(`${WEB_URL}/owner/accounting`, { waitUntil: 'networkidle' });
  const initBtn = page.getByRole('button', { name: 'Initialize Standard Gym COA' });
  if (await initBtn.isVisible().catch(() => false)) {
    await initBtn.click();
    await page.getByText('Trial Balance & Balance Sheet Balanced').waitFor({ state: 'visible', timeout: 15000 });
  }

  const wsMeta = await page.evaluate(async () => {
    const ctxRes = await fetch('/api/proxy/owner/context');
    const ctx = await ctxRes.json();
    const orgId = ctx.workspaces[0].organization.id;
    const entityId = ctx.workspaces[0].legalEntities[0].id;
    const branch1Id = ctx.workspaces[0].branches[0].id;
    return { orgId, entityId, branch1Id };
  });

  // 3. Ensure ₹6,000.00 3-Month Gold Membership Plan exists under /owner/members
  await page.goto(`${WEB_URL}/owner/members`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '+ Membership Plan' }).click();
  await page.getByPlaceholder('QTR-3M').fill('GOLD-3M');
  await page.getByPlaceholder('3-Month Transformation').fill('3-Month Gold Membership');
  await page.getByPlaceholder('6000.00').fill('6000.00');
  await page.getByRole('button', { name: 'Save Plan' }).click();
  await page.getByText('Membership plan saved.').first().waitFor({ state: 'visible', timeout: 10000 });

  // 4. Navigate to /owner/crm -> Comms & Classifier Sandbox -> Simulate WhatsApp Enquiry
  await page.goto(`${WEB_URL}/owner/crm`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Comms & Classifier' }).click();
  await page.getByText('SIMULATED ONLY').first().waitFor({ state: 'visible', timeout: 10000 });
  await page.getByLabel('Display Name').fill('Karthik Rajan');
  await page.getByLabel('Sender JID / @Handle').fill('919840011122@c.us');
  await page.getByLabel('Inbound Message Text').fill('Hi, how much for a three-month membership?');
  await page.getByRole('button', { name: 'Simulate Inbound Enquiry' }).click();
  await page.getByText(/Simulated WHATSAPP_MOCK Ingested/).first().waitFor({ state: 'visible', timeout: 10000 });
  await page.getByRole('button', { name: 'Approve Draft (Phase 6 Ready)' }).first().click();
  await page.getByText('APPROVED_FOR_PHASE6').first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase5_01_comms_simulator.png');

  // 5. Kanban Board + Household Shared-Phone Protection (Anita Rao & Vikram Rao on +919840055566)
  await page.getByRole('button', { name: 'Kanban' }).click();
  await page.getByText('Karthik Rajan').first().waitFor({ state: 'visible', timeout: 10000 });

  await page.getByRole('button', { name: 'New Lead' }).click();
  await page.getByPlaceholder('e.g. Karthik Rajan').fill('Anita Rao');
  await page.getByPlaceholder('+91 98400 11122').fill('+919840055566');
  await page.getByRole('button', { name: 'Create Lead' }).click();
  await page.getByText(/Lead LD-.*created/).first().waitFor({ state: 'visible', timeout: 10000 });

  await page.getByRole('button', { name: 'New Lead' }).click();
  await page.getByPlaceholder('e.g. Karthik Rajan').fill('Vikram Rao');
  await page.getByPlaceholder('+91 98400 11122').fill('+919840055566');
  await page.getByPlaceholder('+91 98400 11122').blur();
  await page.getByText(/household\/corporate numbers are never auto-merged/i).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByRole('button', { name: 'Create Lead' }).click();
  await page.getByText('Vikram Rao').first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase5_02_kanban_board.png');

  // 6. Lead 360 -> Advance Stage -> Book Trial -> Complete Trial
  await page.getByText('Karthik Rajan').first().click();
  await page.getByRole('button', { name: 'Contacted', exact: true }).click();
  await page.getByText('Lead stage updated').first().waitFor({ state: 'visible', timeout: 10000 });

  await page.getByRole('button', { name: /Book Trial/ }).click();
  await page.getByRole('button', { name: 'Confirm Trial Slot' }).click();
  await page.getByText(/Trial FREE_TRIAL booked/).first().waitFor({ state: 'visible', timeout: 10000 });

  // Switch to Trials tab & Complete
  await page.getByRole('button', { name: 'Close drawer' }).first().click().catch(() => {});
  await page.keyboard.press('Escape').catch(() => {});
  await page.goto(`${WEB_URL}/owner/crm`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Trials' }).click();
  await page.getByRole('button', { name: 'Completed' }).first().click();
  await page.getByText('COMPLETED').first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase5_03_trials_and_tasks.png');

  // 7. Create ₹6,000 Quotation (0 GL) -> Verify PDF download (%PDF-) -> Mark Accepted
  await page.getByRole('button', { name: 'Leads' }).click();
  await page.locator('tr', { hasText: 'Karthik Rajan' }).getByRole('button', { name: 'Quote' }).click();
  await selectOptionContaining(page.getByLabel('Select Approved Membership Plan'), '3-Month Gold Membership');
  await page.getByRole('button', { name: 'Create Quotation' }).click();
  await page.getByText(/Quotation QT-.*Zero GL entries posted/).first().waitFor({ state: 'visible', timeout: 10000 });

  await page.getByRole('button', { name: 'Quotations' }).click();
  await page.getByText('QT-').first().waitFor({ state: 'visible', timeout: 10000 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'PDF' }).first().click(),
  ]);
  const dlPath = await download.path();
  const pdfBuf = fs.readFileSync(dlPath);
  assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-', 'Quotation download must be valid %PDF- binary');

  await page.getByRole('button', { name: 'Mark Accepted' }).first().click();
  await page.getByText('ACCEPTED').first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase5_04_quotations_pdf.png');

  // 8. Guided Lead Conversion -> ₹4,000 Partial -> ₹2,000 Final -> Month 1 RevRec
  await page.getByRole('button', { name: 'Leads' }).click();
  await page.locator('tr', { hasText: 'Karthik Rajan' }).getByRole('button', { name: 'Open 360' }).click();
  await page.getByRole('button', { name: 'CONVERT', exact: true }).click();
  await selectOptionContaining(page.locator('form select').nth(1), '3-Month Gold Membership');
  await selectOptionContaining(page.locator('form select').nth(2), 'QT-');
  await page.getByRole('button', { name: 'Confirm Conversion & Post Invoice' }).click();
  await page.getByText(/Lead Converted to Paying Member/).first().waitFor({ state: 'visible', timeout: 15000 });

  const todayIso = new Date().toISOString().slice(0, 10);
  await page.goto(`${WEB_URL}/owner/sales`, { waitUntil: 'networkidle' });
  await page.getByText('INV-000001').first().waitFor({ state: 'visible', timeout: 10000 });

  // ₹4,000.00 partial payment
  await page.getByRole('button', { name: '+ Record Payment' }).click();
  await selectOptionContaining(page.getByLabel('Client'), 'Karthik Rajan');
  await page.getByPlaceholder('4000.00').fill('4000.00');
  await page.getByLabel('Date').fill(todayIso);
  await page.getByLabel(/Apply to Open Invoice/).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Record Payment' }).last().click();
  await page.getByText('Payment verified, posted & official receipt issued.').first().waitFor({ state: 'visible', timeout: 10000 });

  // ₹2,000.00 final payment
  await page.getByRole('button', { name: '+ Record Payment' }).click();
  await selectOptionContaining(page.getByLabel('Client'), 'Karthik Rajan');
  await page.getByPlaceholder('4000.00').fill('2000.00');
  await page.getByLabel('Date').fill(todayIso);
  await page.getByLabel(/Apply to Open Invoice/).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Record Payment' }).last().click();
  await page.getByText('Payment verified, posted & official receipt issued.').first().waitFor({ state: 'visible', timeout: 10000 });

  await page.getByRole('button', { name: /Deferred Schedules/ }).click();
  await page.getByRole('button', { name: 'Run Due Recognition' }).click();
  await page.getByText('Earned ₹2,000.00').first().waitFor({ state: 'visible', timeout: 10000 });

  // Verify GL Accounting Reconciliation
  const recon = await page.evaluate(async ({ orgId, entityId }) => {
    const [tbRes, bsRes] = await Promise.all([
      fetch(`/api/proxy/owner/organizations/${orgId}/accounting/reports/trial-balance?legalEntityId=${entityId}`),
      fetch(`/api/proxy/owner/organizations/${orgId}/accounting/reports/balance-sheet?legalEntityId=${entityId}`),
    ]);
    return { tb: await tbRes.json(), bs: await bsRes.json() };
  }, wsMeta);
  assert.equal(recon.tb.isBalanced, true, 'Trial balance MUST be strictly balanced');
  assert.equal(recon.bs.isBalanced, true, 'Balance sheet MUST be strictly balanced');

  // 9. CRM Reports Isolation + Dark Mode + 390x844 Responsive Mobile + Overview Live KPIs
  await page.goto(`${WEB_URL}/owner/crm`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Reports' }).click();
  await page.getByText('Actual Posted GL Revenue').first().waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('₹2,000.00').first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase5_05_crm_reports.png');

  await page.getByRole('button', { name: 'Toggle color theme' }).click();
  await page.getByRole('button', { name: 'Kanban' }).click();
  await shot(page, 'phase5_06_kanban_dark.png');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB_URL}/owner/crm`, { waitUntil: 'networkidle' });
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert(
    overflow.scrollWidth <= overflow.clientWidth + 2,
    `Horizontal overflow on /owner/crm at 390x844: ${overflow.scrollWidth} > ${overflow.clientWidth}`,
  );
  await shot(page, 'phase5_07_mobile_390x844_crm.png');

  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto(`${WEB_URL}/owner/overview`, { waitUntil: 'networkidle' });
  await page.getByText('Open Leads').first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase5_08_overview_phase5_kpis.png');

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
  assert.equal(http5xx.length, 0, `HTTP 5xx responses: ${http5xx.join(' | ')}`);

  fs.writeFileSync(
    STATE_OUT,
    JSON.stringify(
      {
        orgId: wsMeta.orgId,
        entityId: wsMeta.entityId,
        branch1Id: wsMeta.branch1Id,
        ownerEmail: EMAIL,
        memberEmail: MEMBER_EMAIL,
        reconciliation: {
          tbBalanced: recon.tb.isBalanced,
          bsBalanced: recon.bs.isBalanced,
          tbDebit: recon.tb.totals?.closingDebit?.amountDecimal,
          tbCredit: recon.tb.totals?.closingCredit?.amountDecimal,
          bsAssets: recon.bs.assets?.total?.amountDecimal,
          bsLiabilitiesEquity: recon.bs.totalLiabilitiesAndEquity?.amountDecimal,
        },
      },
      null,
      2,
    ),
  );

  await browser.close();
  console.log('PHASE5_PLAYWRIGHT_PASS');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
