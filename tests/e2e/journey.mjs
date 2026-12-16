// End-to-end journey for the 17 required workflows, driven through the real UI in Google Chrome.
// Usage: start the dev server (npm run dev), then: node tests/e2e/journey.mjs [baseUrl]
// Writes screenshots + results.json to test-results/e2e/. Uses LOCAL DEMO MODE (no Supabase needed);
// cross-client isolation in Supabase is covered separately by tests/rls (Postgres RLS policies).
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] ?? 'http://127.0.0.1:5173';
const OUT = join(process.cwd(), 'test-results', 'e2e');
mkdirSync(OUT, { recursive: true });
const results = [];
let shot = 0;
let current = null;

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});

async function step(n, name, fn) {
  const t0 = Date.now();
  try {
    const note = await fn();
    results.push({ n, name, ok: true, ms: Date.now() - t0, note: note ?? '' });
    console.log(`PASS ${n}. ${name}${note ? ` - ${note}` : ''}`);
  } catch (e) {
    const msg = String(e?.message ?? e).split('\n').filter(Boolean).slice(0, 3).join(' | ');
    results.push({ n, name, ok: false, ms: Date.now() - t0, note: msg });
    console.log(`FAIL ${n}. ${name} - ${msg}`);
    if (current) await current.screenshot({ path: join(OUT, `FAIL_${n}.png`) }).catch(() => {});
  }
}
const snap = async (page, label) => {
  const f = join(OUT, `${String(++shot).padStart(2, '0')}_${label}.png`);
  await page.screenshot({ path: f });
  return f;
};
const state = (page) => page.evaluate(() => {
  const s = window.__apt.editor.getState();
  return { design: s.design, revision: s.revision, savedRevision: s.savedRevision, selection: s.selection, viewMode: s.viewMode, roomFocus: s.roomFocus };
});
const assert = (c, msg) => { if (!c) throw new Error(msg); };
const waitModel = (page) => page.waitForFunction(() => !!window.__apt?.index.current.scene && window.__apt.editor.getState().design.seeded, null, { timeout: 90000, polling: 500 });
const settle = (page, ms = 1200) => page.waitForTimeout(ms);

async function signIn(page, who) {
  await page.goto(`${BASE}/#/`);
  await page.getByRole('button', { name: new RegExp(who) }).click();
  await page.getByRole('heading', { name: /projects/i }).waitFor();
}

// ------------------------------------------------------------------ desktop journey
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, deviceScaleFactor: 1 });
const page = await ctx.newPage();
current = page;
const consoleErrors = [];
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));

// start from a clean local-demo state
await page.goto(`${BASE}/#/`);
await page.evaluate(() => { localStorage.clear(); indexedDB.deleteDatabase('apt-models'); });

await step(1, 'Open the app', async () => {
  await page.goto(`${BASE}/#/`);
  await page.getByText('Local demo mode').first().waitFor();
  await snap(page, 'sign-in');
});

await step(2, 'Sign in (client A, local demo profile)', async () => {
  await signIn(page, 'Demo Client A');
  const names = await page.locator('main li h2').allTextContents();
  await snap(page, 'projects-client-a');
  return `sees: ${names.join(' | ')}`;
});

await step(3, 'Open the apartment', async () => {
  await page.locator('main li', { hasText: 'Demo Apartment - Client A' }).getByRole('button', { name: 'Open' }).click();
  await waitModel(page);
  await page.getByText('DEMO APARTMENT').first().waitFor();
  await settle(page, 2500);
  await snap(page, 'apartment-orbit');
  const s = await state(page);
  return `${s.design.furniture.length} proposed items, ${s.design.lights.length} lights seeded`;
});

await step(4, 'Navigate the rooms (room view, top view, walk-through)', async () => {
  await page.getByRole('tab', { name: /Rooms/ }).click();
  await page.locator('li', { hasText: 'Kitchen' }).getByRole('button', { name: 'View' }).first().click();
  await settle(page, 1800);
  await snap(page, 'room-kitchen');
  let s = await state(page);
  assert(s.viewMode === 'room' && s.roomFocus === 'kitchen', `room view not active (${s.viewMode}/${s.roomFocus})`);
  await page.getByRole('button', { name: 'Top view (plan)' }).click();
  await settle(page, 1800);
  await snap(page, 'top-view');
  await page.locator('li', { hasText: 'Master Bedroom' }).getByRole('button', { name: 'Walk' }).first().click();
  await settle(page, 1000);
  const before = await page.evaluate(() => 0);
  // walk forward with the keyboard for 1.2 s
  await page.locator('canvas').first().click({ position: { x: 700, y: 450 } });
  await page.keyboard.down('w');
  await page.waitForTimeout(1200);
  await page.keyboard.up('w');
  await settle(page, 600);
  await snap(page, 'walk-master-bedroom');
  s = await state(page);
  assert(s.viewMode === 'walk', 'walk mode not active');
  await page.getByRole('button', { name: 'Full apartment (orbit)' }).click();
  await settle(page, 1500);
  return before === 0 ? 'room, top and walk views rendered' : '';
});

let sofaId = null;
await step(5, 'Add a sofa', async () => {
  await page.getByRole('tab', { name: /Furniture/ }).click();
  await page.getByLabel('Search furniture').fill('3-seater');
  const before = (await state(page)).design.furniture.length;
  await page.getByRole('button', { name: 'Add 3-seater sofa' }).click();
  await settle(page, 800);
  const s = await state(page);
  assert(s.design.furniture.length === before + 1, 'sofa not added');
  sofaId = s.selection?.id;
  assert(s.selection?.kind === 'furniture', 'new sofa not selected');
  await snap(page, 'sofa-added');
});

await step(6, 'Move and rotate the sofa', async () => {
  const x = page.getByLabel('Position X');
  const z = page.getByLabel('Position Z');
  const s0 = await state(page);
  const f0 = s0.design.furniture.find((f) => f.id === sofaId);
  await x.fill(String((f0.position[0] + 0.8).toFixed(2)));
  await x.press('Enter');
  await z.fill(String((f0.position[2] - 0.5).toFixed(2)));
  await z.press('Enter');
  await page.getByRole('button', { name: 'Rotate 90°' }).click();
  await settle(page, 600);
  // try to push it below the floor: floor items must stay at y = 0
  const h = page.getByLabel('Height above floor');
  await h.fill('-0.5');
  await h.press('Enter');
  await settle(page, 400);
  const f1 = (await state(page)).design.furniture.find((f) => f.id === sofaId);
  assert(Math.abs(f1.position[0] - f0.position[0]) > 0.5, 'X did not change');
  assert(Math.abs(f1.rotationY - f0.rotationY) > 1.5, 'rotation did not change');
  assert(f1.position[1] === 0, `sofa left the floor (y=${f1.position[1]})`);
  await snap(page, 'sofa-moved-rotated');
  return `pos ${f1.position.map((v) => v.toFixed(2)).join(', ')}, rot ${(f1.rotationY * 180 / Math.PI).toFixed(0)} deg, y clamped to 0`;
});

await step(7, 'Change the sofa colour', async () => {
  // first picker in the properties panel = main fabric slot
  const props = page.getByLabel('Properties');
  await props.getByRole('button', { name: 'Navy Weave' }).first().click();
  await settle(page, 600);
  const f = (await state(page)).design.furniture.find((x) => x.id === sofaId);
  assert(f.slots.fabric?.materialId === 'fabric_navy', `fabric slot is ${JSON.stringify(f.slots.fabric)}`);
  await snap(page, 'sofa-navy');
});

await step(8, 'Change the wall paint (living / dining)', async () => {
  await page.getByRole('tab', { name: /Finishes/ }).click();
  await page.getByLabel('Room', { exact: true }).selectOption('living_dining');
  await page.getByRole('tab', { name: 'Walls' }).click();
  await page.getByRole('button', { name: 'Sage Green' }).click();
  await settle(page, 800);
  const s = await state(page);
  assert(s.design.surfaces['Living_Dining_Wall']?.materialId === 'paint_sage', `surfaces: ${JSON.stringify(s.design.surfaces)}`);
  await snap(page, 'wall-sage');
});

await step(9, 'Change the flooring (living / dining to walnut wood)', async () => {
  await page.getByRole('tab', { name: 'Floor' }).click();
  await page.getByRole('tab', { name: 'Wood flooring' }).click().catch(() => {});
  await page.getByRole('button', { name: 'Wood Flooring - Walnut' }).click();
  await settle(page, 1200);
  const s = await state(page);
  assert(s.design.surfaces['Living_Dining_Floor']?.materialId === 'wood_floor_walnut', `floor: ${JSON.stringify(s.design.surfaces['Living_Dining_Floor'])}`);
  await snap(page, 'floor-walnut');
});

await step(10, 'Adjust the lights (evening preset, add a pendant, dim it)', async () => {
  await page.getByRole('tab', { name: /Lighting/ }).click();
  await page.getByRole('button', { name: 'Evening' }).click();
  await page.getByLabel('Light type').selectOption('pendant');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await settle(page, 500);
  const slider = page.getByLabel('Brightness', { exact: true });
  await slider.fill('35');
  await slider.dispatchEvent('pointerup');
  await settle(page, 800);
  const s = await state(page);
  const pend = s.design.lights.find((l) => l.type === 'pendant');
  assert(s.design.environment.timeOfDay === 'evening', 'evening not applied');
  assert(pend && pend.brightness === 35, `pendant brightness ${pend?.brightness}`);
  await page.getByRole('button', { name: 'Show ceiling' }).click();
  await settle(page, 1500);
  await snap(page, 'lighting-evening');
  await page.getByRole('button', { name: 'Hide ceiling' }).click();
});

await step(11, 'Save', async () => {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+s');
  await page.getByText('All changes saved').waitFor({ timeout: 15000 });
  const s = await state(page);
  assert(s.revision === s.savedRevision, 'revision not saved');
});

let before;
await step(12, 'Refresh the page', async () => {
  before = (await state(page)).design;
  await page.reload();
  await waitModel(page);
  await settle(page, 2000);
  await snap(page, 'after-refresh');
});

await step(13, 'Confirm the changes persisted', async () => {
  const d = (await state(page)).design;
  const sofa = d.furniture.find((f) => f.id === sofaId);
  assert(sofa, 'sofa missing after refresh');
  assert(sofa.slots.fabric?.materialId === 'fabric_navy', 'sofa colour lost');
  assert(d.surfaces['Living_Dining_Wall']?.materialId === 'paint_sage', 'wall paint lost');
  assert(d.surfaces['Living_Dining_Floor']?.materialId === 'wood_floor_walnut', 'flooring lost');
  assert(d.environment.timeOfDay === 'evening', 'lighting preset lost');
  assert(JSON.stringify(d) === JSON.stringify(before), 'design differs from before refresh');
  return 'design identical before and after refresh';
});

await step(14, 'Create another version', async () => {
  await page.getByRole('tab', { name: /Versions/ }).click();
  await page.getByLabel('Version name').fill('Option A - sage & walnut');
  await page.getByRole('button', { name: 'Save', exact: true }).last().click();
  await page.getByText('Option A - sage & walnut').first().waitFor();
  // change the design, then save a second version
  await page.getByRole('tab', { name: /Finishes/ }).click();
  await page.getByLabel('Room', { exact: true }).selectOption('living_dining');
  await page.getByRole('tab', { name: 'Walls' }).click();
  await page.getByRole('button', { name: 'Powder Blue' }).click();
  await page.getByRole('tab', { name: 'Floor' }).click();
  await page.getByRole('tab', { name: 'Marble' }).click();
  await page.getByRole('button', { name: 'Italian Marble - White' }).click();
  await settle(page, 600);
  await page.getByRole('tab', { name: /Versions/ }).click();
  await page.getByLabel('Version name').fill('Option B - blue & marble');
  await page.getByRole('button', { name: 'Save', exact: true }).last().click();
  await page.getByText('Option B - blue & marble').first().waitFor();
  await snap(page, 'versions');
});

await step(15, 'Compare versions side by side', async () => {
  await page.locator('li', { hasText: 'Option A - sage & walnut' }).getByRole('button', { name: 'Compare' }).click();
  await page.waitForURL(/compare/);
  await page.waitForFunction(() => document.querySelectorAll('canvas').length === 2, null, { timeout: 30000 });
  await settle(page, 5000);
  const diff = await page.locator('details summary').textContent();
  await snap(page, 'compare');
  await page.getByRole('button', { name: /Back to editor/ }).click();
  await waitModel(page);
  return diff ?? '';
});

await step(16, 'Export a screenshot', async () => {
  await settle(page, 2000);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.getByRole('button', { name: 'Download screenshot' }).click()]);
  const f = join(OUT, `export_${dl.suggestedFilename()}`);
  await dl.saveAs(f);
  const size = statSync(f).size;
  assert(size > 20000, `screenshot too small (${size} bytes)`);
  return `${dl.suggestedFilename()} (${Math.round(size / 1024)} KB)`;
});

await step(17, 'Client B cannot see or open client A’s project', async () => {
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, 'Demo Client B');
  const names = await page.locator('main li h2').allTextContents();
  assert(!names.some((n) => /Client A/.test(n)), `client B sees: ${names.join(', ')}`);
  await page.goto(`${BASE}/#/p/p_demo`);
  await page.getByText(/do not have access|not found/i).first().waitFor({ timeout: 10000 });
  await snap(page, 'client-b-denied');
  return `client B sees only: ${names.join(' | ')}; direct link refused`;
});

// ------------------------------------------------------------------ undo/redo + warnings sanity (desktop, designer)
await step('18', 'Extra: undo / redo and overlap warning', async () => {
  await page.goto(`${BASE}/#/`);
  await page.getByRole('heading', { name: /projects/i }).waitFor();
  await page.locator('main li').first().getByRole('button', { name: 'Open' }).click();
  await waitModel(page);
  await page.getByRole('tab', { name: /Furniture/ }).click();
  await page.getByLabel('Search furniture').fill('Coffee table');
  await page.getByRole('button', { name: /^Add Coffee table/ }).first().click();
  await page.getByRole('button', { name: /^Add Coffee table/ }).first().click();
  await settle(page, 600);
  const warn = await page.getByRole('alert').filter({ hasText: /Overlaps/i }).count();
  const n1 = (await state(page)).design.furniture.length;
  await page.keyboard.press('Control+z');
  const n2 = (await state(page)).design.furniture.length;
  await page.keyboard.press('Control+y');
  const n3 = (await state(page)).design.furniture.length;
  assert(n2 === n1 - 1 && n3 === n1, `undo/redo counts ${n1}/${n2}/${n3}`);
  assert(warn > 0, 'no overlap warning shown for two stacked tables');
  return 'undo/redo ok, overlap warning shown';
});
await ctx.close();

// ------------------------------------------------------------------ mobile
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const mp = await m.newPage();
current = mp;
await step('M1', 'Mobile: sign in, open, tools drawer, walk buttons', async () => {
  await signIn(mp, 'Demo Client A');
  await mp.locator('main li', { hasText: 'Demo Apartment - Client A' }).getByRole('button', { name: 'Open' }).click();
  await waitModel(mp);
  await settle(mp, 2500);
  await snap(mp, 'mobile-editor');
  await mp.getByRole('button', { name: /Design tools/ }).click();
  await mp.getByRole('tab', { name: /Finishes/ }).waitFor();
  await snap(mp, 'mobile-drawer');
  await mp.getByRole('button', { name: 'Close panel' }).click();
  await mp.getByRole('button', { name: 'Walk through (first person)' }).click();
  await mp.getByRole('button', { name: 'Walk forward' }).waitFor();
  await settle(mp, 1500);
  await snap(mp, 'mobile-walk');
});
await m.close();
await browser.close();

writeFileSync(join(OUT, 'results.json'), JSON.stringify({ base: BASE, at: new Date().toISOString(), results, consoleErrors }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed. Console errors: ${consoleErrors.length}`);
consoleErrors.slice(0, 10).forEach((e) => console.log('  console:', e.slice(0, 200)));
process.exit(failed.length ? 1 : 0);
