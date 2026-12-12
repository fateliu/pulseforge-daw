import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'node:fs';

const OUT = 'artifacts';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:4173/?qa=1', { waitUntil: 'networkidle' });
await page.waitForTimeout(700);

const snap = () => page.evaluate(() => {
  const qa = window.__PULSEFORGE__;
  const project = qa.project();
  return {
    id: project.id,
    bpm: project.bpm,
    notes: project.tracks.reduce((sum, t) => sum + t.pattern.notes.length, 0),
    selectedNotes: project.tracks.reduce((sum, t) => sum + t.pattern.notes.filter((n) => n.velocity > 0).length, 0),
    automation: project.tracks.reduce((sum, t) => sum + t.pattern.automation.length, 0),
    steps: project.tracks.reduce((sum, t) => sum + t.pattern.steps.flat().filter((v) => v > 0).length, 0),
    playing: qa.playing(),
    canUndo: qa.canUndo(),
    canRedo: qa.canRedo(),
    position: qa.position(),
  };
});

const report = { errors, checks: {} };
const initial = await snap();

// select bass track (has notes), then draw a note on empty upper area
await page.locator('.channel').nth(1).click();
await page.waitForTimeout(150);
const box = await page.locator('.piano-canvas').boundingBox();
await page.mouse.click(box.x + box.width * 0.47, box.y + box.height * 0.22);
await page.waitForTimeout(250);
const added = await snap();
await page.keyboard.press('Control+z');
await page.waitForTimeout(250);
const undone = await snap();
await page.keyboard.press('Control+y');
await page.waitForTimeout(250);
const redone = await snap();

report.checks.noteUndoRedo = {
  initial: initial.notes,
  added: added.notes,
  undone: undone.notes,
  redone: redone.notes,
  canUndoAfterRedo: redone.canUndo,
  canRedoAfterUndo: undone.canRedo,
};

// automation point
await page.click('.chip:has-text("CUTOFF")');
const beforeAuto = await snap();
await page.mouse.click(box.x + box.width * 0.63, box.y + box.height * 0.92);
await page.waitForTimeout(250);
const afterAuto = await snap();
report.checks.automation = { before: beforeAuto.automation, after: afterAuto.automation };
await page.screenshot({ path: `${OUT}/13-auto-point.png` });
await page.click('.chip:has-text("VELOCITY")');

// keyboard recording while transport runs
await page.click('.transport-btn.play');
await page.waitForTimeout(700);
await page.click('.transport-btn.rec');
const beforeRec = await snap();
await page.keyboard.down('z');
await page.waitForTimeout(450);
await page.keyboard.up('z');
await page.waitForTimeout(250);
const afterRec = await snap();
await page.click('.transport-btn.rec');
await page.click('.transport-btn.play');
report.checks.recording = {
  before: beforeRec.notes,
  after: afterRec.notes,
  position: afterRec.position,
  playing: beforeRec.playing,
};

// drum step toggling
await page.click('.tab:nth-child(2)');
await page.waitForTimeout(150);
const beforeDrum = await snap();
await page.locator('.step-cell').nth(1).click();
await page.waitForTimeout(200);
const afterDrum = await snap();
report.checks.drums = { before: beforeDrum.steps, after: afterDrum.steps };

// demo switching resets project
await page.click('.demo-btn:nth-child(2)');
await page.waitForTimeout(300);
const demo2 = await snap();
report.checks.demoSwitch = { id: demo2.id, bpm: demo2.bpm, notes: demo2.notes };

report.errors = errors;
writeFileSync(`${OUT}/qa-report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
