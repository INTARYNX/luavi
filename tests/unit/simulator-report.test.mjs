import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Report from '../../site/app/js/simulator/report.js';

const model = {
  totalWh: 10,
  usableWh: 80,
  batteryWh: 100,
  reservePct: 20,
  infeasibleM: 0,
  maxCrabDeg: 0,
  rth: { minMarginWh: 5, atMeters: 0, atSeconds: 0 },
  wind: { speed: 0, from: 0, limit: 10 }
};
const samples = { t: [0, 10], lon: [7.4, 7.41], lat: [46.9, 46.9], agl: [50, 50], amsl: [600, 600], d: [0, 100] };
const report = (obstacles) => Report.compute(samples, [], [], {}, { ceiling: 120, coverage: 'full', model, obstacles });
const measured = (minClearanceM) => ({ minClearanceM, atMeters: 40, tallestM: 12, everyM: 25 });

test('buildings: a collision or a tight clearance is flagged', () => {
  assert.equal(report(measured(-3)).feasibility.status, 'OBSTACLE');
  assert.equal(report(measured(4)).feasibility.status, 'OBSTACLE');
  assert.equal(report(measured(30)).feasibility.status, 'OK');
});

test('buildings: none found, not measured and in progress read differently', () => {
  const none = report(measured(null));
  assert.equal(none.feasibility.status, 'OK');
  assert.match(Report.render(none), /no building under the route \(checked every 25 m/);
  assert.match(Report.render(report(null)), /not assessed/);
  assert.match(Report.render(report({ pending: true })), /being checked/);
});
