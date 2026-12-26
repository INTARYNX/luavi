/* End-to-end checks. Every outside service is simulated, so a run never
   depends on swisstopo being up and never sends anything out. */
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SQUARE = [
  [6.615, 46.528],
  [6.625, 46.528],
  [6.625, 46.534],
  [6.615, 46.534],
  [6.615, 46.528]
];

async function open(page, { zones = [], fail = false, path = '/app/index.html' } = {}) {
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => {
    if (/Content Security Policy/.test(m.text())) problems.push(m.text());
  });
  await page.route(
    (url) => url.hostname !== 'localhost',
    (route) => {
      const url = route.request().url();
      if (!url.includes('/identify')) return route.abort();
      if (url.includes('swissboundaries3d-land')) return route.fulfill({ json: { results: [{}] } });
      if (fail) return route.fulfill({ status: 503, body: 'down' });
      return route.fulfill({ json: { results: url.includes('einschraenkungen-drohnen') ? zones : [] } });
    }
  );
  await page.addInitScript(() => {
    localStorage.setItem('lumi.disclaimer.ok', '1');
    localStorage.setItem('lumi.howto.seen', '1');
    if (!localStorage.getItem('luavi.lang')) localStorage.setItem('luavi.lang', 'fr');
  });
  await page.goto(path);
  return problems;
}

async function draw(page) {
  await page.evaluate(async (ring) => {
    const { applyShape } = await import('/app/js/planner/planner.js');
    applyShape('Polygon', ring);
  }, SQUARE);
  await expect(page.locator('#verdict')).toContainText(/Contrôle du|Geprüft|Checked/);
}

async function declare(page, values = {}) {
  for (const [id, v] of Object.entries({ assembly: 'no', builtUp: 'no', ...values }))
    await page.selectOption('#' + id, v);
}

test('a clear mission is compliant on the points checked, and no more', async ({ page }) => {
  const problems = await open(page);
  await declare(page);
  await draw(page);
  await expect(page.locator('#verdict')).toHaveClass(/verdict-ok/);
  await expect(page.locator('#verdict')).toContainText('NOTAM');
  expect(problems).toEqual([]);
});

test('an undeclared condition is never compliant', async ({ page }) => {
  await open(page);
  await draw(page);
  await expect(page.locator('#verdict')).toHaveClass(/verdict-verify/);
});

test('unreachable airspace layers are never compliant', async ({ page }) => {
  await open(page, { fail: true });
  await declare(page);
  await draw(page);
  await expect(page.locator('#verdict')).toHaveClass(/verdict-verify/);
  await expect(page.locator('#zoneList')).toContainText('illisible');
});

test('a no-fly zone forbids and offers a request draft', async ({ page }) => {
  const zone = {
    layerBodId: 'ch.bazl.einschraenkungen-drohnen',
    attributes: { zone_name_fr: 'Zone test', zone_name_en: 'Test zone', zone_restriction_id: 'REG_MTOM_ALL' }
  };
  await open(page, { zones: [zone] });
  await declare(page);
  await draw(page);
  await expect(page.locator('#verdict')).toHaveClass(/verdict-forbidden/);
  await page.locator('.zone-req').first().click();
  await expect(page.locator('dialog.sheet textarea')).toHaveValue(/120 m AGL/);
  const heights = await page.locator('dialog.sheet button').evaluateAll((els) => els.map((e) => e.offsetHeight));
  expect(heights.length).toBe(2);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(40);
  const axe = await new AxeBuilder({ page }).include('dialog.sheet').analyze();
  expect(axe.violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => v.id)).toEqual([]);
});

test('language switch translates the planner', async ({ page }) => {
  await open(page);
  await page.selectOption('#lang', 'de');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('#plannerRail')).toContainText('Flugbedingungen');
});

test('exports: KML, GeoJSON and backup', async ({ page }) => {
  await open(page);
  await draw(page);
  for (const [act, name] of [
    ['kml', 'luavi_mission.kml'],
    ['geojson', 'luavi_mission.geojson']
  ]) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`[data-act="${act}"]`)]);
    expect(dl.suggestedFilename()).toBe(name);
  }
  await page.click('text=Mes données');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-export]')]);
  expect(dl.suggestedFilename()).toMatch(/^luavi_backup_.*\.json$/);
});

test('Operations shows fictitious data as such and can start empty', async ({ page }) => {
  const problems = await open(page);
  await draw(page);
  await page.click('#modeOperations');
  await expect(page.locator('.demo-banner')).toContainText('fictives');
  await expect(page.locator('#missionDrone option:checked')).toContainText('C2');
  page.on('dialog', (d) => d.accept());
  await page.click('[data-d="empty"]');
  await expect(page.locator('.demo-banner')).toContainText('Vos données');
  for (const view of ['slots', 'sora', 'operator', 'journal', 'mission'])
    await page.click(`#nav [data-view="${view}"]`);
  expect(problems).toEqual([]);
});

test('unreadable stored data is set aside, never overwritten', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('x')) {
      sessionStorage.setItem('x', '1');
      localStorage.setItem('luavi.operations.v1', '{broken');
    }
  });
  await open(page, { path: '/app/index.html#operations' });
  await expect(page.locator('.demo-banner')).toContainText('illisibles');
  const kept = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.includes('.illisible.'))
      .map((k) => localStorage.getItem(k))
  );
  expect(kept).toContain('{broken');
});

test('phone: bottom bar, readable analysis, nothing overflows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.locator('#tabbar')).toBeVisible();
  await page.click('#tabbar [data-tab="plan"]');
  await expect(page.locator('#placeSearch')).toBeVisible();
  await page.click('#tabbar [data-tab="analysis"]');
  await expect(page.locator('#analysisPanel')).toHaveClass(/open/);
  await page.click('#tabbar [data-tab="ops"]');
  await expect(page.locator('.demo-banner > span')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('phone: every section of Operations opens and can be read', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const problems = await open(page);
  const inSight = async (selector) => {
    await expect(page.locator('#sidebar')).toHaveCSS('height', '44px');
    const top = await page.locator(selector).evaluate((e) => {
      const r = e.getBoundingClientRect();
      return e.contains(document.elementFromPoint(r.left + r.width / 2, Math.max(r.top, 0) + 20));
    });
    expect(top, selector + ' is covered').toBe(true);
  };
  await page.click('#tabbar [data-tab="ops"]');
  await inSight('#view-mission .card >> nth=0');
  for (const view of ['slots', 'sora', 'operator', 'journal', 'mission']) {
    await page.click('#mobileToggle');
    await page.click(`#nav [data-view="${view}"]`);
    await expect(page.locator('#sidebar')).toHaveClass(/collapsed/);
    await inSight('#view-' + view);
    expect((await page.locator('#views').boundingBox()).height).toBeGreaterThan(400);
    expect(await page.locator('#views').evaluate((e) => e.scrollWidth - e.clientWidth), view).toBe(0);
  }
  await page.click('#mobileToggle');
  await page.click('#nav [data-view="operator"]');
  await page.click('#btnAddMember');
  const dialog = page.locator('#operationsOverlays dialog[open]');
  await expect(dialog.locator('.btn.primary')).toHaveCSS('border-radius', '8px');
  await dialog.locator('.btn.ghost').click();
  await page.click('#mobileToggle');
  await page.click('#nav [data-view="mission"]');
  await page.click('#btnBackToPlanTop');
  await expect(page.locator('#tabbar [data-tab="map"]')).toHaveAttribute('aria-current', 'page');
  expect(problems).toEqual([]);
});

test('phone: the menu, the sections and a slot appear at once, without sliding', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const boxAfter = (action, panel) =>
    page.evaluate(
      ([a, p]) => {
        document.querySelector(a).click();
        const r = document.querySelector(p).getBoundingClientRect();
        return [r.left, r.top, r.height];
      },
      [action, panel]
    );
  expect(await boxAfter('#tabbar [data-tab="ops"]', '#sidebar')).toEqual([0, 0, 44]);
  expect((await boxAfter('#mobileToggle', '#sidebar'))[2]).toBe(844 - 71);
  expect(await boxAfter('#nav [data-view="slots"]', '#sidebar')).toEqual([0, 0, 44]);
  expect((await boxAfter('.cal-event', '#drawer')).slice(0, 2)).toEqual([0, 0]);
  expect((await boxAfter('#drawerClose', '#drawer'))[0]).toBe(390);
  const [, top, height] = await boxAfter('#tabbar [data-tab="analysis"]', '#analysisPanel');
  expect(top + height).toBeCloseTo(844 - 71, 0);
});

test('phone: a section shows its content at once, with a single scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await open(page);
  await page.click('#tabbar [data-tab="ops"]');
  const first = {
    mission: '#missionSummary',
    slots: '.weekdays',
    operator: '#operationsOperator',
    journal: '#logTable'
  };
  for (const [view, content] of Object.entries(first)) {
    await page.click(`#opsTabs [data-view="${view}"]`);
    expect((await page.locator(content).boundingBox()).y, view).toBeLessThan(280);
  }
  await page.click('#opsTabs [data-view="slots"]');
  await page
    .locator('.calendar-day', { has: page.locator('.cal-event') })
    .first()
    .click();
  await expect(page.locator('#slotList [data-open]').first()).toBeInViewport();
  await expect(page.locator('#opsTabs')).toBeInViewport();
  /* Nothing may move the page itself: the map would show under the content. */
  const moved = await page.evaluate(() => {
    document.getElementById('main').scrollTop = 200;
    return document.getElementById('main').scrollTop + document.body.scrollTop + window.scrollY;
  });
  expect(moved).toBe(0);

  await page.click('#opsTabs [data-view="sora"]');
  const steps = await page.locator('#wizPick option').count();
  for (let i = 0; i < steps; i++) {
    await page.selectOption('#wizPick', String(i));
    expect((await page.locator('.wiz-main .card-body').boundingBox()).y).toBeLessThan(740 / 2);
  }
  for (const view of ['slots', 'operator', 'journal', 'sora']) {
    await page.click(`#opsTabs [data-view="${view}"]`);
    const sideways = await page
      .locator(`#view-${view} *`)
      .evaluateAll((all) =>
        all
          .filter((e) => e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX))
          .map((e) => e.id || e.className)
      );
    expect(sideways, view).toEqual([]);
  }
});

test('landing and privacy pages load cleanly', async ({ page }) => {
  const problems = await open(page, { path: '/index.html' });
  await expect(page.locator('.hero .sub')).toContainText('drone');
  await page.goto('/privacy.html');
  await expect(page.locator('h1')).toContainText('Confidentialité');
  expect(problems).toEqual([]);
});

test('landing shows each reader their own pictures, all of which load', async ({ page }) => {
  for (const [lang, width] of [
    ['fr', 1440],
    ['de', 1440],
    ['en', 320]
  ]) {
    await page.setViewportSize({ width, height: 800 });
    await open(page, { path: '/index.html?lang=' + lang });
    await expect(page.locator('[data-shot="plan"]')).toHaveAttribute('src', `landing/plan-${lang}-1920.webp`);
    const broken = await page.evaluate(async () => {
      const bad = [];
      for (const img of document.images) {
        img.loading = 'eager';
        await img.decode().catch(() => bad.push(img.src));
      }
      return bad;
    });
    expect(broken).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('3D views load their local engines', async ({ page }) => {
  for (const path of ['/app/volume.html', '/app/simulator.html']) {
    const problems = await open(page, { path });
    await page.waitForFunction(
      (p) => (p.includes('volume') ? !!(window.THREE && window.maptalks) : !!window.Cesium),
      path
    );
    expect(problems.filter((p) => /Content Security|is not defined/.test(p))).toEqual([]);
  }
});

async function violations(page) {
  const r = await new AxeBuilder({ page }).exclude('#mapid').analyze();
  return r.violations
    .filter((v) => ['serious', 'critical'].includes(v.impact))
    .map((v) => {
      const targets = v.nodes.slice(0, 4).map((n) => n.target.join(' '));
      return `${v.id}: ${targets.join(' | ')} (${v.nodes.length})`;
    });
}

for (const [name, setup] of [
  ['landing', async (page) => page.goto('/index.html')],
  ['planner', async (page) => draw(page)],
  ['operations', async (page) => page.click('#modeOperations')],
  [
    'operations flight',
    async (page) => {
      await declare(page);
      await draw(page);
      await page.click('#modeOperations');
    }
  ],
  [
    'operations slots',
    async (page) => {
      await page.click('#modeOperations');
      await page.click('#nav [data-view="slots"]');
    }
  ],
  [
    'operations sora',
    async (page) => {
      await page.click('#modeOperations');
      await page.click('#nav [data-view="sora"]');
    }
  ],
  [
    'operations operator',
    async (page) => {
      await page.click('#modeOperations');
      await page.click('#nav [data-view="operator"]');
    }
  ],
  [
    'operations journal',
    async (page) => {
      await page.click('#modeOperations');
      await page.click('#nav [data-view="journal"]');
    }
  ],
  [
    'operations slot',
    async (page) => {
      await page.click('#modeOperations');
      await page.click('#nav [data-view="slots"]');
      await page.locator('.cal-event').first().click();
      await expect(page.locator('#drawer')).toHaveCSS('transform', 'none');
    }
  ],
  [
    'operations new slot',
    async (page) => {
      await page.click('#modeOperations');
      await page.click('#nav [data-view="slots"]');
      await page.click('#btnNewSlot');
    }
  ]
]) {
  test(`no serious accessibility violation: ${name}`, async ({ page }) => {
    await open(page);
    await setup(page);
    expect(await violations(page)).toEqual([]);
  });
}

test('no serious accessibility violation: the steps of the SORA wizard', async ({ page }) => {
  await open(page);
  await page.click('#modeOperations');
  await page.click('#nav [data-view="sora"]');
  const steps = page.locator('.wiz-steps button');
  const found = [];
  for (let i = 0; i < (await steps.count()); i++) {
    await steps.nth(i).click();
    found.push(...(await violations(page)).map((v) => `step ${i + 1}: ${v}`));
  }
  expect(found).toEqual([]);
});
