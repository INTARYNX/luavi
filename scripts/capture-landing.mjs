/* Retakes the landing page pictures from the running application, so they
   always show the real product. Needs a network connection and a GPU.
     npm start            (in another terminal)
     node scripts/capture-landing.mjs [only]     e.g. "sim"                    */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.env.LUAVI_URL || 'http://localhost:8123';
const only = process.argv[2];
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'landing');
mkdirSync(out, { recursive: true });

/* A survey on the edge of the Bern-Belp zone, and one in the Lauterbrunnen valley. */
const BERN = {
  view: [46.9585, 7.478, 14],
  ring: [
    [7.4665, 46.9585],
    [7.4745, 46.9632],
    [7.4865, 46.9612],
    [7.4885, 46.9545],
    [7.4735, 46.9528],
    [7.4665, 46.9585]
  ]
};
const VALLEY = {
  view: [46.593, 7.908, 15],
  ring: [
    [7.9055, 46.5905],
    [7.9065, 46.5955],
    [7.909, 46.5965],
    [7.9108, 46.5915],
    [7.9055, 46.5905]
  ]
};

const browser = await chromium.launch({
  channel: process.env.CI ? undefined : 'msedge',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist']
});

async function planner(lang, mission, size = { width: 1440, height: 860 }) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2 });
  await ctx.route(/analytics\./, (r) => r.abort());
  await ctx.addInitScript((l) => {
    localStorage.setItem('lumi.disclaimer.ok', '1');
    localStorage.setItem('lumi.howto.seen', '1');
    localStorage.setItem('luavi.lang', l);
  }, lang);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(base + '/app/index.html');
  if (mission) {
    await page.evaluate(async (m) => {
      const { map, applyShape } = await import('/app/js/planner/planner.js');
      document.getElementById('assembly').value = 'no';
      document.getElementById('builtUp').value = 'no';
      map.setView([m.view[0], m.view[1]], m.view[2], { animate: false });
      applyShape('Polygon', m.ring);
    }, mission);
    await page.locator('#verdict').waitFor({ state: 'visible' });
    await page.waitForTimeout(3000);
  }
  return page;
}

/* The browser encodes WebP itself: no image library to install. */
async function save(page, png, name, widths) {
  for (const w of widths) {
    const url = await page
      .context()
      .newPage()
      .then(async (p) => {
        await p.goto('about:blank');
        const u = await p.evaluate(
          async ([b64, width]) => {
            const img = new Image();
            img.src = 'data:image/png;base64,' + b64;
            await img.decode();
            const c = document.createElement('canvas');
            c.width = width;
            c.height = Math.round((img.height * width) / img.width);
            const g = c.getContext('2d');
            g.imageSmoothingQuality = 'high';
            g.drawImage(img, 0, 0, c.width, c.height);
            return [c.toDataURL('image/webp', 0.8), c.width + 'x' + c.height];
          },
          [png.toString('base64'), w]
        );
        await p.close();
        return u;
      });
    const buf = Buffer.from(url[0].split(',')[1], 'base64');
    writeFileSync(join(out, `${name}-${w}.webp`), buf);
    console.log(`${name}-${w}.webp  ${url[1]}  ${Math.round(buf.length / 1024)} KB`);
  }
}

const shots = {
  ...Object.fromEntries(
    ['fr', 'de', 'en'].map((l) => [
      'plan-' + l,
      async () => {
        const page = await planner(l, BERN);
        await save(page, await page.screenshot(), 'plan-' + l, [960, 1920]);
        await page.locator('.zone-req').first().click();
        await page.waitForTimeout(400);
        await page.evaluate(() => document.activeElement.blur());
        await save(page, await page.locator('dialog.sheet textarea').screenshot(), 'request-' + l, [1100]);
      }
    ])
  ),
  async volume() {
    const page = await planner('fr', VALLEY, { width: 1500, height: 900 });
    await page.evaluate(async () => (await import('/app/js/planner/planner.js')).showPreview('volume.html'));
    await page.waitForTimeout(14000);
    await save(page, await page.locator('#previewFrame').screenshot(), 'volume', [800, 1600]);
  },
  async sim() {
    const page = await planner('fr', VALLEY, { width: 1500, height: 900 });
    await page.evaluate(async () => (await import('/app/js/planner/planner.js')).showPreview('simulator.html'));
    await page.waitForTimeout(16000);
    await page.frameLocator('#previewFrame').getByText('10×').click();
    await page.waitForTimeout(14000);
    await page.frameLocator('#previewFrame').getByText('1×', { exact: true }).click();
    await page.waitForTimeout(5000);
    await save(page, await page.locator('#previewFrame').screenshot(), 'sim', [800, 1600]);
  },
  async ops() {
    const page = await planner('fr', BERN, { width: 1440, height: 860 });
    await page.click('#modeOperations');
    await page.click('#nav [data-view="sora"]');
    await page.waitForTimeout(500);
    await save(page, await page.screenshot(), 'ops-sora', [960, 1920]);
  },
  /* Sharing picture: the top of the page itself. Run once more after the others. */
  async og() {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, locale: 'fr-CH' });
    await ctx.route(/analytics\./, (r) => r.abort());
    const page = await ctx.newPage();
    await page.goto(base + '/index.html?lang=fr', { waitUntil: 'networkidle' });
    await page.screenshot({ path: join(out, '..', 'og-image.jpg'), type: 'jpeg', quality: 82 });
  }
};

const results = await Promise.allSettled(
  Object.entries(shots)
    .filter(([k]) => !only || k.startsWith(only))
    .map(([, f]) => f())
);
await browser.close();
for (const r of results)
  if (r.status === 'rejected') {
    console.error(r.reason.message);
    process.exitCode = 1;
  }
