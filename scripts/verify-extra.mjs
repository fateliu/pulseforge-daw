import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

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
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);

const report = { errors, steps: {} };
const canvasHash = () => page.evaluate(() => document.querySelector('.piano-canvas').toDataURL().slice(-2000));

// help modal
await page.click('.action-btn[title="快捷键与操作说明"]');
await page.waitForTimeout(200);
report.steps.modal = {
  visible: await page.locator('.modal').isVisible(),
  rows: await page.locator('.modal li').count(),
};
await page.screenshot({ path: `${OUT}/10-help.png` });
await page.click('.modal .action-btn');

// drum pattern A/B/ALL
await page.click('.tab:nth-child(2)');
await page.waitForTimeout(150);
await page.click('.chip:has-text("PAT B")');
const bCells = await page.locator('.step-cell').count();
await page.screenshot({ path: `${OUT}/11-pattern-b.png` });
await page.click('.chip:has-text("32 STEP")');
const allCells = await page.locator('.step-cell').count();
report.steps.patterns = { bCells, allCells };
await page.click('.tab:nth-child(1)');
await page.waitForTimeout(150);

// note add + undo + redo
const box = await page.locator('.piano-canvas').boundingBox();
await page.mouse.click(box.x + box.width * 0.42, box.y + box.height * 0.18);
await page.waitForTimeout(200);
const afterAdd = await canvasHash();
await page.keyboard.press('Control+z');
await page.waitForTimeout(200);
const afterUndo = await canvasHash();
await page.keyboard.press('Control+y');
await page.waitForTimeout(200);
const afterRedo = await canvasHash();
report.steps.undo = {
  addDiffersFromUndo: afterAdd !== afterUndo,
  redoMatchesAdd: afterRedo === afterAdd,
};
await page.keyboard.press('Control+z');

// automation lane
await page.click('.chip:has-text("CUTOFF")');
const automationBefore = await page.locator('.piano-canvas').getAttribute('class');
await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.9);
await page.waitForTimeout(200);
report.steps.automation = { canvasClass: automationBefore, clicked: true };
await page.screenshot({ path: `${OUT}/12-automation.png` });
await page.click('.chip:has-text("VELOCITY")');

// loop wrap: play past project end (16.3s at 118bpm)
await page.click('.transport-btn.play');
await page.waitForTimeout(17500);
report.steps.loop = await page.evaluate(() => ({
  playing: document.querySelector('.transport-btn.play')?.classList.contains('is-on'),
  barBeat: document.querySelector('.bar-beat')?.textContent,
  db: document.querySelector('.vu-db')?.textContent,
}));
await page.click('.transport-btn.play');

// export every demo and measure loudness
async function exportCurrent(name) {
  const downloadPromise = page.waitForEvent('download', { timeout: 120000 });
  await page.click('.action-btn.accent');
  const download = await downloadPromise;
  const path = `${OUT}/${name}.wav`;
  await download.saveAs(path);
  const wav = readFileSync(path);
  const channels = wav.readUInt16LE(22);
  const sampleRate = wav.readUInt32LE(24);
  const bits = wav.readUInt16LE(34);
  const dataBytes = wav.readUInt32LE(40);
  let peak = 0;
  let sum = 0;
  let count = 0;
  for (let i = 44; i + 1 < wav.length; i += 2) {
    const v = wav.readInt16LE(i) / 32768;
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
    count++;
  }
  return {
    name,
    bytes: wav.length,
    riff: wav.toString('ascii', 0, 4),
    channels,
    sampleRate,
    bits,
    seconds: +(dataBytes / (channels * bits / 8) / sampleRate).toFixed(2),
    peak: +peak.toFixed(3),
    rms: +Math.sqrt(sum / count).toFixed(3),
  };
}

report.steps.exports = [];
for (const [index, name] of [['1', 'demo1'], ['2', 'demo2'], ['3', 'demo3']]) {
  await page.click(`.demo-btn:nth-child(${index})`);
  await page.waitForTimeout(400);
  report.steps.exports.push(await exportCurrent(name));
  await page.waitForTimeout(200);
}

report.errors = errors;
writeFileSync(`${OUT}/extra-report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
