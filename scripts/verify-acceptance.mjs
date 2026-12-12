import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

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
await page.waitForTimeout(600);

const report = { errors, checks: {} };
const project = () => page.evaluate(() => {
  const p = window.__PULSEFORGE__.project();
  return {
    id: p.id,
    name: p.name,
    bpm: p.bpm,
    tracks: p.tracks.length,
    notes: p.tracks.reduce((s, t) => s + t.pattern.notes.length, 0),
    master: p.master,
    playing: window.__PULSEFORGE__.playing(),
    position: window.__PULSEFORGE__.position(),
  };
});

// tempo change while playing, no jump or crash
await page.click('.demo-cta');
await page.waitForTimeout(1200);
await page.fill('.field input[type=number]', '142');
await page.waitForTimeout(1200);
const tempo = await project();
report.checks.tempo = { bpm: tempo.bpm, playing: tempo.playing, position: +tempo.position.toFixed(2) };
await page.click('.transport-btn.play');
await page.waitForTimeout(300);

// save project
const savePromise = page.waitForEvent('download', { timeout: 20000 });
await page.click('.action-btn[title="保存工程 JSON"]');
const save = await savePromise;
const savePath = `${OUT}/saved-project.json`;
await save.saveAs(savePath);
const saved = JSON.parse(readFileSync(savePath, 'utf8'));
report.checks.save = {
  filename: save.suggestedFilename(),
  name: saved.name,
  bpm: saved.bpm,
  tracks: saved.tracks.length,
  notes: saved.tracks.reduce((s, t) => s + t.pattern.notes.length, 0),
  masterKeys: Object.keys(saved.master).sort(),
};

// modify + load
saved.name = 'QA Reloaded';
saved.bpm = 101;
saved.master.eqMid = 5;
writeFileSync(savePath, JSON.stringify(saved));
await page.locator('input[type=file]').setInputFiles(savePath);
await page.waitForTimeout(600);
const loaded = await project();
report.checks.load = {
  id: loaded.id,
  name: loaded.name,
  bpm: loaded.bpm,
  tracks: loaded.tracks,
  notes: loaded.notes,
  eqMid: loaded.master.eqMid,
  status: await page.locator('.status-line').textContent(),
};
await page.screenshot({ path: `${OUT}/15-loaded.png` });

// master EQ knob present and interactive (drag)
const eqKnob = page.locator('.panel-fx .knob-svg').first();
const box = await eqKnob.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 12, { steps: 5 });
await page.mouse.up();
await page.waitForTimeout(200);
const afterEq = await project();
report.checks.eq = { before: loaded.master.eqLow, after: afterEq.master.eqLow };

// reverb decay knob should regenerate the impulse without errors
const reverbKnob = page.locator('.panel-fx .knob-svg').nth(3);
const rbox = await reverbKnob.boundingBox();
await page.mouse.move(rbox.x + rbox.width / 2, rbox.y + rbox.height / 2);
await page.mouse.down();
await page.mouse.move(rbox.x + rbox.width / 2, rbox.y + rbox.height / 2 - 14, { steps: 5 });
await page.mouse.up();
await page.waitForTimeout(200);
const afterReverb = await project();
report.checks.reverb = { decay: afterReverb.master.reverbDecay };

report.errors = errors;
writeFileSync(`${OUT}/acceptance-report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
