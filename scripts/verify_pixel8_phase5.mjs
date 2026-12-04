import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const STATE_PATH =
  process.env.PHASE5_STATE ||
  '/Users/m.lokesh/.gemini/antigravity/brain/5a4cf187-f6ab-434a-a14e-48dca6de4c6f/scratch/phase5_ui_state.json';
const SHOTS_DIR =
  process.env.SHOTS_DIR ||
  '/Users/m.lokesh/.gemini/antigravity/brain/5a4cf187-f6ab-434a-a14e-48dca6de4c6f/shots';
const ADB = `${process.env.HOME}/Library/Android/sdk/platform-tools/adb`;
const SERIAL = 'emulator-5554';
const PKG = 'app.forgefitness.forge_app';

const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
assert(state.ownerEmail && state.memberEmail, 'phase5_ui_state.json requires ownerEmail & memberEmail');

function adb(args, opts = {}) {
  return execFileSync(ADB, ['-s', SERIAL, ...args], {
    encoding: opts.buffer ? undefined : 'utf8',
    ...opts,
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function dumpXml() {
  adb(['shell', 'uiautomator', 'dump', '/sdcard/ui.xml']);
  return adb(['shell', 'cat', '/sdcard/ui.xml']);
}

function parseNodes(xml) {
  const nodes = [];
  const re = /<node\s+([^>]+)>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const attrs = m[1];
    const get = (k) => {
      const am = attrs.match(new RegExp(`${k}="([^"]*)"`));
      return am ? am[1].replace(/&#10;/g, '\n') : '';
    };
    const b = get('bounds').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (!b) continue;
    const x1 = Number(b[1]);
    const y1 = Number(b[2]);
    const x2 = Number(b[3]);
    const y2 = Number(b[4]);
    nodes.push({
      cls: get('class'),
      text: get('text'),
      desc: get('content-desc'),
      hint: get('hint'),
      clickable: get('clickable') === 'true',
      cx: Math.round((x1 + x2) / 2),
      cy: Math.round((y1 + y2) / 2),
    });
  }
  return nodes;
}

function findNode(nodes, matcher) {
  return nodes.find((n) => {
    const vals = [n.desc.trim(), n.text.trim(), n.hint.trim()].filter(Boolean);
    return vals.some((v) =>
      typeof matcher === 'string' ? v.includes(matcher) : matcher.test(v),
    );
  });
}

async function tapMatching(matcher, retries = 10, delayMs = 750) {
  for (let i = 0; i < retries; i++) {
    const xml = dumpXml();
    const nodes = parseNodes(xml);
    const n = findNode(nodes, matcher);
    if (n) {
      adb(['shell', 'input', 'tap', String(n.cx), String(n.cy)]);
      return n;
    }
    await sleep(delayMs);
  }
  throw new Error(`Timed out waiting for UI node matching ${matcher}`);
}

async function waitForText(matcher, retries = 15, delayMs = 1000) {
  for (let i = 0; i < retries; i++) {
    const xml = dumpXml();
    const nodes = parseNodes(xml);
    const n = findNode(nodes, matcher);
    if (n) return { node: n, xml, nodes };
    await sleep(delayMs);
  }
  throw new Error(`Timed out waiting for text ${matcher}`);
}

function inputTextEscaped(str) {
  const escaped = str.replace(/([#&|;$`"'\\()<>*? ])/g, '\\$1');
  adb(['shell', 'input', 'text', escaped]);
}

function screenshot(filename) {
  const buf = adb(['exec-out', 'screencap', '-p'], { buffer: true });
  const dest = path.join(SHOTS_DIR, filename);
  fs.writeFileSync(dest, buf);
  return dest;
}

async function signIn(email, password) {
  adb(['shell', 'pm', 'clear', PKG]);
  await sleep(600);
  adb(['shell', 'am', 'start', '-W', '-n', `${PKG}/.MainActivity`]);
  await waitForText('Email or phone', 15, 800);

  await tapMatching('Email or phone');
  await sleep(350);
  inputTextEscaped(email);
  await sleep(300);

  await tapMatching('Password');
  await sleep(350);
  inputTextEscaped(password);
  await sleep(300);

  try {
    await tapMatching(/^Log In$/, 2, 400);
  } catch {
    adb(['shell', 'input', 'keyevent', 'KEYCODE_BACK']);
    await sleep(400);
    await tapMatching(/^Log In$/);
  }
}

async function main() {
  // 1. Pocket Owner QA on Pixel_8 against isolated :3045 forge_test
  await signIn(state.ownerEmail, 'ForgeStrong#123');
  await waitForText(/Open Leads|Pending Follow-Ups|Finance/i, 15, 1000);
  await sleep(1000);
  screenshot('emu_p5_01_owner_overview.png');

  // Tap Finance bottom nav explicitly (regex avoids Overview KPI card match!)
  await tapMatching(/^Finance(\n|$)/);
  await waitForText(/Summary|Balances|Operations/i, 12, 800);
  await sleep(900);
  screenshot('emu_p5_02_owner_finance.png');

  // Tap CRM bottom nav explicitly -> verify Messaging Boundary + Live CRM Leads + Add Lead
  await tapMatching(/^CRM(\n|$)/);
  await waitForText(/Open Leads|Karthik Rajan|Anita Rao/i, 15, 1000);
  await sleep(900);
  screenshot('emu_p5_03_pocket_crm.png');

  await tapMatching('Add Lead');
  await waitForText('Prospect Name', 8, 600);
  await tapMatching('Prospect Name');
  await sleep(300);
  inputTextEscaped('Meena Sundaram');
  await sleep(300);
  await tapMatching('Phone / WhatsApp Number');
  await sleep(300);
  inputTextEscaped('9840099881');
  await sleep(300);
  try {
    await tapMatching('Create Lead', 2, 400);
  } catch {
    adb(['shell', 'input', 'keyevent', 'KEYCODE_BACK']);
    await sleep(400);
    await tapMatching('Create Lead');
  }
  await waitForText('Meena Sundaram', 12, 800);
  screenshot('emu_p5_04_crm_lead_created.png');

  // 2. Member 5-tab regression check
  await signIn(state.memberEmail, 'ForgeStrong#123');
  await waitForText(/Home|Exercises|Log workout/i, 15, 1000);
  await sleep(1000);
  const homeDump = dumpXml();
  const homeNodes = parseNodes(homeDump);
  for (const tab of ['Home', 'Exercises', 'Learn', 'Inbox', 'Settings']) {
    assert(findNode(homeNodes, new RegExp(`^${tab}(\\n|$)`)), `Missing required bottom tab: ${tab}`);
  }
  screenshot('emu_p5_05_member_regression.png');

  console.log('PIXEL8_PHASE5_ALL_PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
