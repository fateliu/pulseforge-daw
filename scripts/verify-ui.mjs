import { chromium } from 'playwright-core';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';

const URL = process.env.DAW_URL ?? 'http://localhost:4173/';
const OUT = 'artifacts';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ??
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const context = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/01-initial.png` });

const report = { url: URL, errors, steps: {} };
try {
  report.steps.layout = await page.evaluate(() => {
  const rect = (selector) => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  };
  const canvases = [...document.querySelectorAll('canvas')].map((c) => ({
    cls: c.className,
    w: Math.round(c.getBoundingClientRect().width),
    h: Math.round(c.getBoundingClientRect().height),
    pixels: [c.width, c.height],
  }));
  return {
    title: document.title,
    bodyScroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    viewport: [window.innerWidth, window.innerHeight],
    topbar: rect('.topbar'),
    editor: rect('.editor-area'),
    rack: rect('.track-rack'),
    synth: rect('.synth-panel'),
    piano: rect('.piano-canvas'),
    channels: document.querySelectorAll('.channel').length,
    knobs: document.querySelectorAll('.knob').length,
    canvases,
  };
});

// 1) play demo
await page.click('.transport-btn.play');
await page.waitForTimeout(1600);
report.steps.play = await page.evaluate(() => ({
  playing: document.querySelector('.transport-btn.play')?.classList.contains('is-on'),
  barBeat: document.querySelector('.bar-beat')?.textContent,
  db: document.querySelector('.vu-db')?.textContent,
  status: document.querySelector('.status-line')?.textContent?.slice(0, 80),
  canvasNonBlank: (() => {
    const c = document.querySelector('.viz-bars');
    if (!c) return 0;
    const ctx = c.getContext('2d');
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] + data[i + 1] + data[i + 2] > 90) lit++;
    }
    return lit;
  })(),
}));
await page.screenshot({ path: `${OUT}/02-playing.png` });

// 2) stop, switch demos
await page.click('.transport-btn.play');
await page.waitForTimeout(300);
await page.click('.demo-btn:nth-child(2)');
await page.waitForTimeout(350);
report.steps.demo2 = await page.evaluate(() => ({
  bpm: document.querySelector('.field input')?.value,
  name: document.querySelector('.status-line')?.textContent,
  meta: document.querySelector('.editor-meta')?.textContent,
}));
await page.screenshot({ path: `${OUT}/03-lofi.png` });
await page.click('.demo-btn:nth-child(3)');
await page.waitForTimeout(350);
report.steps.demo3 = await page.evaluate(() => ({
  bpm: document.querySelector('.field input')?.value,
  name: document.querySelector('.status-line')?.textContent,
}));
await page.screenshot({ path: `${OUT}/04-acid.png` });

// 3) play acid and verify meters move
await page.click('.transport-btn.play');
await page.waitForTimeout(1300);
report.steps.acidPlay = await page.evaluate(() => ({
  db: document.querySelector('.vu-db')?.textContent,
  barBeat: document.querySelector('.bar-beat')?.textContent,
  meters: [...document.querySelectorAll('.meter-fill, .vu-fill')].map((el) => getComputedStyle(el).transform),
}));
await page.screenshot({ path: `${OUT}/05-acid-playing.png` });

// 4) drum editor interaction
await page.click('.tab:nth-child(2)');
await page.waitForTimeout(250);
const beforeSteps = await page.locator('.step-cell.is-hit').count();
await page.locator('.step-cell').nth(3).click();
await page.waitForTimeout(120);
const afterSteps = await page.locator('.step-cell.is-hit').count();
report.steps.drums = { beforeSteps, afterSteps, rows: await page.locator('.drum-row').count() };
await page.screenshot({ path: `${OUT}/06-drums.png` });

// 5) piano roll drawing
await page.click('.tab:nth-child(1)');
await page.waitForTimeout(250);
const canvas = page.locator('.piano-canvas');
const box = await canvas.boundingBox();
if (box) {
  await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.4);
  await page.waitForTimeout(200);
  await page.mouse.click(box.x + box.width * 0.65, box.y + box.height * 0.45);
  await page.waitForTimeout(200);
}
report.steps.roll = await page.evaluate(() => ({
  selected: document.querySelector('.toolbar-hint')?.textContent,
  chips: [...document.querySelectorAll('.chip')].length,
}));
await page.screenshot({ path: `${OUT}/07-piano.png` });

// 6) knob drag on master volume
const masterKnob = page.locator('.master-strip .knob-svg').first();
const knobBox = await masterKnob.boundingBox();
if (knobBox) {
  await page.mouse.move(knobBox.x + knobBox.width / 2, knobBox.y + knobBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(knobBox.x + knobBox.width / 2, knobBox.y + knobBox.height / 2 - 40, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(150);
}
report.steps.knob = await page.evaluate(() => ({
  masterValue: document.querySelector('.master-strip .knob-value')?.textContent,
}));

// 7) export wav
await page.click('.transport-btn.play');
await page.waitForTimeout(200);
const downloadPromise = page.waitForEvent('download', { timeout: 120000 });
await page.click('.action-btn.accent');
const download = await downloadPromise;
const path = `${OUT}/export.wav`;
await download.saveAs(path);
const wav = readFileSync(path);
const riff = wav.toString('ascii', 0, 4);
const wave = wav.toString('ascii', 8, 12);
const channels = wav.readUInt16LE(22);
const sampleRate = wav.readUInt32LE(24);
const bits = wav.readUInt16LE(34);
const dataBytes = wav.readUInt32LE(40);
report.steps.export = {
  filename: download.suggestedFilename(),
  bytes: wav.length,
  riff,
  wave,
  channels,
  sampleRate,
  bits,
  frames: dataBytes / (channels * bits / 8),
  seconds: +(dataBytes / (channels * bits / 8) / sampleRate).toFixed(2),
  peak: (() => {
    let max = 0;
    for (let i = 44; i + 1 < wav.length; i += 2) max = Math.max(max, Math.abs(wav.readInt16LE(i)) / 32768);
    return +max.toFixed(4);
  })(),
  rms: (() => {
    let sum = 0;
    let count = 0;
    for (let i = 44; i + 1 < wav.length; i += 2) {
      const v = wav.readInt16LE(i) / 32768;
      sum += v * v;
      count++;
    }
    return +Math.sqrt(sum / Math.max(1, count)).toFixed(4);
  })(),
};
await page.screenshot({ path: `${OUT}/08-after-export.png` });
} catch (error) {
  report.fatal = error instanceof Error ? `${error.message}\n${error.stack}` : String(error);
  await page.screenshot({ path: `${OUT}/99-fatal.png` }).catch(() => undefined);
} finally {
  report.errors = errors;
  writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
}

