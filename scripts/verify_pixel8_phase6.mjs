import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const STATE_PATH =
  process.env.PHASE6_STATE ||
  '/Users/m.lokesh/.gemini/antigravity/brain/5a4cf187-f6ab-434a-a14e-48dca6de4c6f/scratch/phase6_ui_state.json';
const SHOTS_DIR =
  process.env.SHOTS_DIR ||
  '/Users/m.lokesh/.gemini/antigravity/brain/5a4cf187-f6ab-434a-a14e-48dca6de4c6f/shots';
const ADB = `${process.env.HOME}/Library/Android/sdk/platform-tools/adb`;
const SERIAL = 'emulator-5554';
const PKG = 'app.forgefitness.forge_app';

const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
assert(state.ownerEmail && state.memberEmail, 'phase6_ui_state.json requires ownerEmail & memberEmail');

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
      return am
        ? am[1]
            .replace(/&#10;/g, '\n')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
        : '';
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

async function tapMatching(matcher, retries = 12, delayMs = 750) {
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
  // 1. Pocket Owner QA against :3045 forge_test
  await signIn(state.ownerEmail, 'ForgeStrong#123');
  await waitForText(/Unread Inbox|Open Leads|Finance/i, 15, 1000);
  await sleep(1000);
  screenshot('emu_p6_01_owner_overview.png');

  // 2. CRM Tab -> Business Inbox chip
  await tapMatching(/^CRM(\n|$)/);
  await waitForText(/Leads|Karthik Rajan/i, 12, 800);
  await tapMatching(/^Inbox$/);
  await sleep(600);
  adb(['shell', 'input', 'swipe', '540', '1650', '540', '600', '300']);
  await waitForText(/Karthik Rajan|Sandbox Mock WA/i, 15, 1000);
  await sleep(800);
  screenshot('emu_p6_02_pocket_inbox.png');

  // 3. Open Karthik Rajan conversation thread -> verify message + add mobile reply
  await tapMatching('Karthik Rajan');
  await waitForText(/three months|INTERNAL NOTE|INV-000001/i, 15, 900);

  await tapMatching('Reply via Business Inbox...');
  await sleep(300);
  inputTextEscaped('Checking in from mobile');
  await sleep(400);
  await tapMatching(/Send message/i, 10, 600);
  await sleep(1400);
  screenshot('emu_p6_03_inbox_thread_reply.png');

  // 4. Trigger Send INV-000001 PDF to WhatsApp sheet directly inside Inbox Thread
  await tapMatching('Send INV-000001 PDF');
  await waitForText(/Zero GL Impact|Queue & Send PDF to WhatsApp/i, 12, 800);
  await sleep(600);
  screenshot('emu_p6_04_send_whatsapp_doc.png');
  await tapMatching('Queue & Send PDF to WhatsApp');
  await sleep(1000);

  // 5. Member 5-tab & Exercise regression check (completely isolated from Owner Comms)
  await signIn(state.memberEmail, 'ForgeStrong#123');
  await waitForText(/Home|Exercises|Log workout/i, 15, 1000);
  await sleep(1000);
  const homeDump = dumpXml();
  const homeNodes = parseNodes(homeDump);
  for (const tab of ['Home', 'Exercises', 'Learn', 'Inbox', 'Settings']) {
    assert(findNode(homeNodes, new RegExp(`^${tab}(\\n|$)`)), `Missing required bottom tab: ${tab}`);
  }
  screenshot('emu_p6_05_member_regression.png');

  console.log('PIXEL8_PHASE6_ALL_PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
