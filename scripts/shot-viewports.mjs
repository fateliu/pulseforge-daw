import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

mkdirSync('artifacts', { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const metrics = await page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.y) };
    };
    return {
      scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
      topbar: rect('.topbar'),
      workspace: rect('.workspace'),
      synth: rect('.synth-panel'),
      piano: rect('.piano-canvas'),
      rack: rect('.track-rack'),
      clipX: document.documentElement.scrollWidth > window.innerWidth,
      clipY: document.documentElement.scrollHeight > window.innerHeight,
    };
  });
  console.log(w, h, JSON.stringify(metrics), errors);
  await page.screenshot({ path: `artifacts/viewport-${w}x${h}.png` });
  await page.close();
}
await browser.close();
