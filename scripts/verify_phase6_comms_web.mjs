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
  process.env.PHASE6_STATE_OUT ||
  '/Users/m.lokesh/.gemini/antigravity/brain/5a4cf187-f6ab-434a-a14e-48dca6de4c6f/scratch/phase6_ui_state.json';

assert(EMAIL, 'PW_EMAIL env var is required');
fs.mkdirSync(SHOTS_DIR, { recursive: true });
fs.mkdirSync(path.dirname(STATE_OUT), { recursive: true });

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

  try {

  // 1. Login & Verify CSRF + HttpOnly Session Cookie + Phase 6 Shell Subtitle
  await page.goto(`${WEB_URL}/login`, { waitUntil: 'networkidle' });
  await page.getByPlaceholder('owner@forgefitness.app').fill(EMAIL);
  await page.getByPlaceholder('Enter password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign In to Owner Console' }).click();
  await page.waitForURL('**/owner/overview', { timeout: 15000 });
  await page.waitForLoadState('networkidle');

  const cookies = await context.cookies();
  const sessionCookie = cookies.find((c) => c.name === 'forge_owner_session');
  assert(sessionCookie && sessionCookie.httpOnly, 'HttpOnly forge_owner_session cookie required');

  const secRes = await page.evaluate(async () => {
    const noCsrf = await fetch('/api/proxy/owner/context', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return { noCsrfStatus: noCsrf.status };
  });
  assert.equal(secRes.noCsrfStatus, 403, 'BFF POST without X-Forge-CSRF must return 403');
  consoleErrors.length = 0;

  await page.getByText('Business OS • Phase 6 Comms & Automation').first().waitFor({ state: 'visible', timeout: 10000 });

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

  // 3. Open Business Inbox -> Channels & OpenWA Connection Center
  await page.goto(`${WEB_URL}/owner/inbox`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Channels & OpenWA/ }).click();
  await page.getByText('OpenWA & WhatsApp Connection Center').waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('Provider Engine Capability Matrix').waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('Instagram Graph: Phase 7 Deferred').waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase6_01_channels_openwa.png');

  // 4. Switch to Inbox tab -> Simulate Inbound WA -> Internal Note + Suggested Draft + Reply + Sim Ack
  await page.getByRole('button', { name: 'Inbox', exact: true }).click();
  await page.getByRole('button', { name: /Sim WA/ }).click();
  await page.getByLabel('Sender Display Name').fill('Karthik Rajan');
  await page.getByLabel('Sender WhatsApp JID / Phone / @lid').fill('919840077101@c.us');
  await page.getByLabel('Incoming Message Text').fill('Hi, what is the fee for three months?');
  await page.getByRole('button', { name: 'Simulate Inbound' }).click();
  await page.getByText('Karthik Rajan').first().waitFor({ state: 'visible', timeout: 10000 });

  await page.getByRole('button', { name: 'Internal Note' }).click();
  await page.getByPlaceholder(/Write private internal staff note/).fill('Internal note: prefers 7 AM slot.');
  await page.getByRole('button', { name: 'Save Note' }).click();
  await page.getByText('INTERNAL TEAM NOTE').first().waitFor({ state: 'visible', timeout: 10000 });

  await page.getByRole('button', { name: 'Insert Draft' }).click();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByText('PROVIDER_ACCEPTED').first().waitFor({ state: 'visible', timeout: 10000 });
  await page.getByRole('button', { name: 'Sim Ack: Delivered' }).first().click();
  await page.getByText('DELIVERED').first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase6_02_inbox_3col_desktop.png');

  // 5. CRM -> Quote ₹6,000 -> Accept -> Convert -> Sales Send Invoice PDF to WhatsApp -> Partial & Final Payments -> RevRec
  await page.goto(`${WEB_URL}/owner/crm`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Leads' }).click();
  await page.locator('tr', { hasText: 'Karthik Rajan' }).getByRole('button', { name: 'Quote' }).click();
  await selectOptionContaining(page.getByLabel('Select Approved Membership Plan'), '3-Month Gold Membership');
  await page.getByRole('button', { name: 'Create Quotation' }).click();
  await page.getByText(/Quotation QT-.*Zero GL entries posted/).first().waitFor({ state: 'visible', timeout: 10000 });

  await page.getByRole('button', { name: 'Quotations' }).click();
  await page.getByRole('button', { name: 'Mark Accepted' }).first().click();
  await page.getByText('ACCEPTED').first().waitFor({ state: 'visible', timeout: 10000 });

  await page.getByRole('button', { name: 'Leads' }).click();
  await page.locator('tr', { hasText: 'Karthik Rajan' }).getByRole('button', { name: 'Open 360' }).click();
  await page.getByRole('button', { name: 'CONVERT', exact: true }).click();
  await selectOptionContaining(page.locator('form select').nth(1), '3-Month Gold Membership');
  await selectOptionContaining(page.locator('form select').nth(2), 'QT-');
  await page.getByRole('button', { name: 'Confirm Conversion & Post Invoice' }).click();
  await page.getByText(/Lead Converted to Paying Member/).first().waitFor({ state: 'visible', timeout: 15000 });

  await page.goto(`${WEB_URL}/owner/sales`, { waitUntil: 'networkidle' });
  await page.getByText('INV-000001').first().waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('tr', { hasText: 'INV-000001' }).getByRole('button', { name: 'WhatsApp' }).click();
  await page.getByText('Official PDFKit E-Bill • Zero Accounting Journal Mutation').waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('Hi Karthik Rajan').first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase6_03_sales_send_whatsapp_modal.png');

  await page.getByRole('button', { name: 'Send PDF to WhatsApp' }).click();
  await page.getByText(/Queued & dispatched INV-000001 PDF/).first().waitFor({ state: 'visible', timeout: 10000 });

  const todayIso = new Date().toISOString().slice(0, 10);
  await page.getByRole('button', { name: '+ Record Payment' }).click();
  await selectOptionContaining(page.getByLabel('Client'), 'Karthik Rajan');
  await page.getByPlaceholder('4000.00').fill('4000.00');
  await page.getByLabel('Date').fill(todayIso);
  await page.getByLabel(/Apply to Open Invoice/).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Record Payment' }).last().click();
  await page.getByText('Payment verified, posted & official receipt issued.').first().waitFor({ state: 'visible', timeout: 10000 });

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

  const recon = await page.evaluate(async ({ orgId, entityId }) => {
    const [tbRes, bsRes] = await Promise.all([
      fetch(`/api/proxy/owner/organizations/${orgId}/accounting/reports/trial-balance?legalEntityId=${entityId}`),
      fetch(`/api/proxy/owner/organizations/${orgId}/accounting/reports/balance-sheet?legalEntityId=${entityId}`),
    ]);
    return { tb: await tbRes.json(), bs: await bsRes.json() };
  }, wsMeta);
  assert.equal(recon.tb.isBalanced, true, 'Trial Balance MUST remain strictly balanced after e-billing');
  assert.equal(recon.bs.isBalanced, true, 'Balance Sheet MUST remain strictly balanced after e-billing');

  // 6. Templates Tab (EN + TA)
  await page.goto(`${WEB_URL}/owner/inbox`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Templates \(/ }).click();
  await page.getByText('INVOICE_NOTICE_EN').first().waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('INVOICE_NOTICE_TA').first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase6_04_templates_versions.png');

  // 7. Campaigns Tab (Eligible Audience Screening)
  await page.getByRole('button', { name: /Campaigns \(/ }).click();
  await page.getByRole('button', { name: /Build Audience Preview/ }).click();
  await selectOptionContaining(page.getByLabel('Segment'), 'All Active Contacts');
  await page.getByRole('button', { name: 'Run Suppression Preview' }).click();
  await page.getByText('Audience Preview —').first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase6_05_campaigns_eligible.png');

  // 8. Automation Workflows A-E & Dry-Run Test Mode
  await page.getByRole('button', { name: /Automation \(/ }).click();
  await page.getByText('Workflow A — New Membership Invoice & Welcome').first().waitFor({ state: 'visible', timeout: 10000 });
  await page.getByRole('button', { name: 'Test Mode (Dry-Run)' }).first().click();
  await page.getByText('Dry-Run Execution Trace').waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase6_06_workflows_test_mode.png');
  await page.getByRole('button', { name: 'Close modal' }).click();

  // 9. Dark Mode + Queue, Consent & SLA + Multilingual STOP Evaluation
  await page.getByRole('button', { name: 'Toggle color theme' }).click();
  await page.getByRole('button', { name: /Queue, Consent & SLA/ }).click();
  await page.getByText('SLA & Verified Delivery Telemetry').waitFor({ state: 'visible', timeout: 10000 });
  await page.getByRole('button', { name: 'Test Multilingual STOP' }).click();
  await page.getByText(/OPT_OUT_CLEAR/).first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase6_07_queue_consent_sla_dark.png');

  // Switch back Light + Check 390x844 Mobile Inbox & Phase 6 Overview KPI
  await page.getByRole('button', { name: 'Toggle color theme' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB_URL}/owner/inbox`, { waitUntil: 'networkidle' });
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert(
    overflow.scrollWidth <= overflow.clientWidth + 2,
    `Horizontal overflow on /owner/inbox at 390x844: ${overflow.scrollWidth} > ${overflow.clientWidth}`,
  );
  await shot(page, 'phase6_08_mobile_390x844_inbox.png');

  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto(`${WEB_URL}/owner/overview`, { waitUntil: 'networkidle' });
  await page.getByText('Unread Inbox Messages').first().waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'phase6_09_overview_phase6_kpis.png');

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
  console.log('PHASE6_PLAYWRIGHT_PASS');
  } catch (err) {
    try {
      const dbgPath = path.join(SHOTS_DIR, 'phase6_debug_fail.png');
      await page.screenshot({ path: dbgPath, fullPage: true });
      const url = page.url();
      const txt = await page.evaluate(() => document.body?.innerText?.slice(0, 600) || '');
      console.error('DEBUG_URL:', url);
      console.error('DEBUG_BODY:', txt);
      console.error('DEBUG_CONSOLE:', consoleErrors);
      console.error('DEBUG_PAGE_ERR:', pageErrors);
      console.error('DEBUG_5XX:', http5xx);
    } catch {}
    await browser.close().catch(() => {});
    throw err;
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
