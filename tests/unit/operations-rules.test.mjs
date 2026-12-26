/* Self-test of Operations regulatory engine (operations/rules.js).
 *
 * The engine is pure JavaScript with no DOM dependency, so it can be run
 * under Node without a browser. Run it from the repository root:
 *
 *   npm test
 *
 * The cases below are the regulatory statements Operations makes to
 * the authorities; they are the assertions that must stay true.
 */

import * as OperationsRules from '../../site/app/js/operations/rules.js';

let passed = 0;
const failures = [];

function check(label, condition, detail) {
  if (condition) {
    passed++;
    return;
  }
  failures.push(label + (detail ? ' — ' + detail : ''));
}

function eq(label, actual, expected) {
  check(label, actual === expected, 'got ' + JSON.stringify(actual) + ', expected ' + JSON.stringify(expected));
}

/* ── Fixtures ─────────────────────────────────────────────────────── */

const ZURICH_CTR = {
  properties: {
    label: 3328011,
    zone_name_en: 'CTR ZURICH',
    zone_restriction_id: 'REQ_AUTHORISATION.CTR',
    zone_reason_id: 'AIR_TRAFFIC',
    zone_restriction_en:
      'The operation of unmanned aircraft weighing more than 250 g is prohibited from an altitude of 120 m above ground.',
    zone_message_en: 'Exemption permits may be applied for at the competent authority.',
    auth_name_en: ['Skyguide'],
    auth_service_en: ['Skyguide Special Flight Office'],
    auth_email: ['drones@zurich-airport.com'],
    auth_phone: ['0041438162211'],
    auth_url_en: ['https://skyguide.ch/services/special-flights'],
    auth_intervalbefore: ['P10DT00H'],
    air_vol_lower_vref: 'AGL',
    air_vol_lower_limit: null,
    air_vol_upper_vref: 'AGL',
    air_vol_upper_limit: null,
    time_permanent: 'Yes'
  }
};

const AERODROME_PERIMETER = {
  properties: {
    label: 3327918,
    zone_name_en: 'LSZH Zurich (Airport perimeter)',
    zone_restriction_id: 'REQ_AUTHORISATION.MTOM_ALL',
    zone_reason_id: 'AIR_TRAFFIC',
    zone_restriction_en: 'The operation of unmanned aircraft is prohibited.',
    zone_message_en: 'Exemption permits may be applied for at the competent authority.',
    auth_name_en: ['Flughafen Zürich AG / Skyguide'],
    auth_service_en: ['Skyguide Special Flight Office'],
    auth_email: ['drones@zurich-airport.com'],
    auth_phone: ['0041438162211'],
    auth_url_en: ['https://www.skyguide.ch/services/special-flights'],
    auth_intervalbefore: ['P10DT00H'],
    air_vol_lower_vref: 'AGL',
    air_vol_lower_limit: null,
    air_vol_upper_vref: 'AGL',
    air_vol_upper_limit: null,
    time_permanent: 'Yes'
  }
};

const NATIONAL_PARK = {
  properties: {
    label: 991,
    zone_name_en: 'Swiss National Park',
    zone_restriction_id: 'REQ_AUTHORISATION.MTOM_ALL',
    zone_reason_id: 'NATURE',
    zone_restriction_en: 'The operation of unmanned aircraft is prohibited.',
    zone_message_en: 'Exemption permits may be applied for at the competent authority.',
    auth_name_en: ['Swiss National Park'],
    auth_service_en: [],
    auth_email: [],
    auth_phone: [],
    auth_url_en: [],
    auth_intervalbefore: ['P14DT00H'],
    air_vol_lower_vref: 'AGL',
    air_vol_lower_limit: 0,
    air_vol_upper_vref: 'AGL',
    air_vol_upper_limit: 300,
    time_permanent: 'Yes'
  }
};

const SQUARE = [
  [8.54, 47.37],
  [8.56, 47.37],
  [8.56, 47.39],
  [8.54, 47.39],
  [8.54, 47.37]
];

const OPERATOR = {
  name: 'Lausanne Airport Flying Club',
  operatorNumber: 'CHE-OP-123456',
  legalForm: 'Association',
  uid: 'CHE-123.456.789',
  address: 'Chemin de la Jetée 1, 1020 Lausanne',
  insurance: { insurer: 'Helvetia', policy: 'AV-99887', sumCHF: 1000000, validUntil: '2027-06-30' }
};

const PILOT = {
  id: 'p1',
  name: 'Nicolas Martin',
  email: 'nicolas@example.ch',
  phone: '+41 79 000 00 00',
  remotePilotCert: 'A2-CH-2024-1187',
  birthYear: 1990
};
const DRONE = {
  id: 'd1',
  label: 'DJI Matrice 300 RTK',
  maker: 'DJI',
  model: 'M300 RTK',
  mtomKg: 6.47,
  droneClass: 'C3',
  remoteId: true
};
const DRONE_SMALL = {
  id: 'd2',
  label: 'DJI Mini 4 Pro',
  maker: 'DJI',
  model: 'Mini 4 Pro',
  mtomKg: 0.249,
  droneClass: 'C0',
  remoteId: true
};

const CTX = {
  operator: OPERATOR,
  pilot: PILOT,
  drone: DRONE,
  hub: { id: 'h1', name: 'Drone Hub Lausanne', lat: 46.548, lon: 6.632, address: 'Lausanne' },
  now: '2026-01-02T00:00:00.000Z',
  start: '2026-01-20T09:00:00.000Z',
  end: '2026-01-20T10:00:00.000Z',
  coverage: 'full',
  landConsent: true,
  zones: []
};

const MISSION = {
  shape: 'Polygon',
  flightType: 'Area',
  droneClass: 'C3',
  coordinates: SQUARE,
  centroid: [8.55, 47.38],
  maxAltitude: 120,
  contingencyBuffer: 30,
  groundRiskBuffer: 60,
  pattern: 'survey',
  lineSpacing: 40
};

/* ── Notice periods ────────────────────────────────────────────────── */

eq('notice period P10DT00H is 10 days', OperationsRules.noticeDays('P10DT00H'), 10);
eq('notice period P01DT00H is 1 day', OperationsRules.noticeDays('P01DT00H'), 1);
eq('notice period P20DT00H is 20 days', OperationsRules.noticeDays('P20DT00H'), 20);
eq('notice period rounds partial days up', OperationsRules.noticeDays('P02DT12H'), 3);
eq('missing notice period is null', OperationsRules.noticeDays(undefined), null);
eq('array notice period takes the first entry', OperationsRules.noticeDays(['P05DT00H']), 5);

/* ── Deadline ──────────────────────────────────────────────────────── */

eq(
  'deadline is the start minus the notice period',
  OperationsRules.deadlineFor('2026-01-20T09:00:00.000Z', 10),
  '2026-01-10T09:00:00.000Z'
);
eq('no start means no deadline', OperationsRules.deadlineFor(null, 10), null);

/* ── Open category ─────────────────────────────────────────────────── */

const r = OperationsRules.evaluate(MISSION, CTX);
eq('a 120 m flight with a C3 stays in the open category', r.category, 'OPEN');
eq('the sub-category of a C3 is A3', r.subcategory, 'A3');
eq('a flight with no zone is ready', r.readiness.level, 'READY');
check('an open flight needs no authorisation', r.authorizations.length === 0, 'got ' + r.authorizations.length);

const overCeiling = OperationsRules.evaluate(Object.assign({}, MISSION, { maxAltitude: 150 }), CTX);
eq('a 150 m flight moves to the specific category', overCeiling.category, 'SPECIFIC');
check(
  'the specific category cites the altitude rule',
  overCeiling.blockers.some((b) => b.code === 'ALT'),
  JSON.stringify(overCeiling.blockers)
);

const bvlos = OperationsRules.evaluate(Object.assign({}, MISSION, { bvlos: true }), CTX);
check(
  'a BVLOS flight is blocked from the open category',
  bvlos.blockers.some((b) => b.code === 'BVLOS')
);
check('BVLOS over uncontrolled ground requires a SORA', bvlos.path.path === 'SORA', bvlos.path.path);
const bvlosCga = OperationsRules.evaluate(Object.assign({}, MISSION, { bvlos: true, controlledGroundArea: true }), CTX);
check('BVLOS over a controlled ground area points to STS-02', bvlosCga.path.path === 'STS-02', bvlosCga.path.path);

const crowd = OperationsRules.evaluate(Object.assign({}, MISSION, { overPeople: true }), CTX);
check('a flight over a crowd requires a SORA', crowd.path.path === 'SORA', crowd.path.path);

/* ── Airspace route ────────────────────────────────────────────────── */

const inCtr = OperationsRules.evaluate(MISSION, Object.assign({}, CTX, { zones: [ZURICH_CTR] }));
eq('a CTR zone produces one authorisation', inCtr.authorizations.length, 1);
const ctrAuth = inCtr.authorizations[0];
eq('the authority of the CTR zone is the one published by the FOCA layer', ctrAuth.authority.name, 'Skyguide');
eq('the notice period comes from the layer', ctrAuth.noticePeriodDays, 10);
eq('the deadline is computed from the notice period', ctrAuth.deadline, '2026-01-10T09:00:00.000Z');
check('the legal basis cites the VLK', ctrAuth.legalBasis.indexOf('SR 748.941') !== -1, ctrAuth.legalBasis);
eq('a zone authorisation is not ready yet', inCtr.readiness.level, 'CONDITIONAL');
eq(
  'a missed notice period blocks the flight',
  OperationsRules.evaluate(MISSION, Object.assign({}, CTX, { zones: [ZURICH_CTR], now: '2026-01-15T00:00:00.000Z' }))
    .readiness.level,
  'BLOCKED'
);
const builtUp = OperationsRules.evaluate(
  Object.assign({}, MISSION, { builtUp: 'yes' }),
  Object.assign({}, CTX, { drone: { droneClass: 'C3', mtomKg: 6 } })
);
check(
  'A3 near a built-up area leaves the open category',
  builtUp.blockers.some((b) => b.code === 'BUILT_UP')
);
eq(
  'an unknown assembly is never ready',
  OperationsRules.evaluate(Object.assign({}, MISSION, { assembly: 'unknown' }), CTX).readiness.level,
  'CONDITIONAL'
);

const perimeter = OperationsRules.evaluate(MISSION, Object.assign({}, CTX, { zones: [AERODROME_PERIMETER] }));
eq('an aerodrome perimeter binds regardless of mass', perimeter.authorizations.length, 1);
eq(
  'the perimeter authority is the operator and the ATC',
  perimeter.authorizations[0].authority.name,
  'Flughafen Zürich AG / Skyguide'
);

const smallDrone = OperationsRules.evaluate(
  MISSION,
  Object.assign({}, CTX, { drone: DRONE_SMALL, zones: [ZURICH_CTR] })
);
eq('a CTR rule above 250 g does not bind a 249 g drone', smallDrone.authorizations.length, 0);

const park = OperationsRules.evaluate(MISSION, Object.assign({}, CTX, { zones: [NATIONAL_PARK] }));
eq('a nature zone produces one authorisation', park.authorizations.length, 1);
eq('the nature zone keeps its own notice period', park.authorizations[0].noticePeriodDays, 14);

const merged = OperationsRules.evaluate(MISSION, Object.assign({}, CTX, { zones: [ZURICH_CTR, AERODROME_PERIMETER] }));
eq('two zones of the same authority are one request', merged.authorizations.length, 1);
eq('the merged request keeps both zones', merged.authorizations[0].zoneCount, 2);
eq('the merged request takes the longest notice period', merged.authorizations[0].noticePeriodDays, 10);

/* A zone whose lower limit is above the planned ceiling cannot be reached. */
const highZone = {
  properties: Object.assign({}, ZURICH_CTR.properties, {
    zone_name_en: 'CTR HIGH',
    air_vol_lower_limit: 200,
    air_vol_upper_limit: 500
  })
};
const below = OperationsRules.evaluate(MISSION, Object.assign({}, CTX, { zones: [highZone] }));
eq('a zone starting above the ceiling is not reachable', below.authorizations.length, 0);

/* ── Obligations ───────────────────────────────────────────────────── */

const noInsurance = OperationsRules.evaluate(
  MISSION,
  Object.assign({}, CTX, { operator: Object.assign({}, OPERATOR, { insurance: null }) })
);
check(
  'a drone over 250 g without insurance is blocked',
  noInsurance.obligations.some((o) => o.code === 'INS' && o.status === 'BLOCK')
);
eq('a missing insurance blocks the flight', noInsurance.readiness.level, 'BLOCKED');

const noOperator = OperationsRules.evaluate(
  MISSION,
  Object.assign({}, CTX, { operator: Object.assign({}, OPERATOR, { operatorNumber: '' }) })
);
check(
  'an unregistered operator is blocked',
  noOperator.obligations.some((o) => o.code === 'REG' && o.status === 'BLOCK')
);

const young = OperationsRules.evaluate(
  MISSION,
  Object.assign({}, CTX, { pilot: Object.assign({}, PILOT, { birthYear: 2015 }) })
);
check(
  'a pilot under 14 is blocked in the specific category',
  young.obligations.some((o) => o.code === 'PILOT' && o.status === 'BLOCK')
);

/* ── Coverage ──────────────────────────────────────────────────────── */

const abroad = OperationsRules.evaluate(MISSION, Object.assign({}, CTX, { coverage: 'none' }));
eq('outside the Swiss data area the flight is not cleared', abroad.readiness.level, 'BLOCKED');

/* ── Dossier ───────────────────────────────────────────────────────── */

const dossier = inCtr.dossier;
eq(
  'the dossier carries the operator number',
  dossier.A_general_information.operator_registration_number,
  'CHE-OP-123456'
);
eq('the dossier carries the notice deadline', dossier.D_airspace.zones[0].deadline_utc, '2026-01-10T09:00:00.000Z');
check('the dossier declares the airspace bulletin check', dossier.D_airspace.daily_bulletin_checked === false);
check('the dossier names the authority', dossier.D_airspace.zones[0].authority === 'Skyguide');

/* ── Geometry ──────────────────────────────────────────────────────── */

/* 0.02° of longitude at 47° N is about 1.51 km, not 2 km. */
const mPerDegLat = 111195;
const mPerDegLon = 111195 * Math.cos((47.38 * Math.PI) / 180);
const expectedArea = 0.02 * mPerDegLat * (0.02 * mPerDegLon);
check(
  'the area of the box matches the local metric frame',
  Math.abs(OperationsRules.areaM2(SQUARE) - expectedArea) / expectedArea < 0.01,
  OperationsRules.areaM2(SQUARE) + ' vs ' + expectedArea
);
check('a point inside the box is detected', OperationsRules.pointInPolygon([8.55, 47.38], SQUARE));
check('a point outside the box is rejected', !OperationsRules.pointInPolygon([9.0, 47.5], SQUARE));
check(
  'the distance from the centre to the edge is half the width',
  Math.abs(OperationsRules.distanceToPathM([8.55, 47.38], SQUARE) - 0.01 * mPerDegLon) < 5,
  String(OperationsRules.distanceToPathM([8.55, 47.38], SQUARE))
);

/* ── Standing authorisations ────────────────────────────────────────── */

const STANDING = {
  id: 'st-1',
  name: 'Standing authorisation — Lausanne Airport flight',
  reference: 'SKY-SF-2026-0412',
  authority: 'Skyguide — Special Flight Office',
  ceiling: 120,
  coveredZones: ['zone-3328011'],
  validUntil: '2027-01-08T00:00:00.000Z',
  conditions: ['Daytime flights only.']
};

const withStanding = OperationsRules.evaluate(
  MISSION,
  Object.assign({}, CTX, {
    zones: [ZURICH_CTR],
    standing: [STANDING]
  })
);
eq('a zone covered by a standing authorisation needs no request', withStanding.authorizations.length, 0);
eq('the coverage is reported', withStanding.coveredByStanding.length, 1);
eq('the standing authorisation is named', withStanding.coveredByStanding[0].coveredBy.reference, 'SKY-SF-2026-0412');

const expiredStanding = Object.assign({}, STANDING, { validUntil: '2020-01-01T00:00:00.000Z' });
const withExpired = OperationsRules.evaluate(
  MISSION,
  Object.assign({}, CTX, {
    zones: [ZURICH_CTR],
    standing: [expiredStanding]
  })
);
eq('an expired standing authorisation covers nothing', withExpired.authorizations.length, 1);

const lowStanding = Object.assign({}, STANDING, { ceiling: 60 });
const aboveStanding = OperationsRules.evaluate(
  Object.assign({}, MISSION, { maxAltitude: 120 }),
  Object.assign({}, CTX, { zones: [ZURICH_CTR], standing: [lowStanding] })
);
eq(
  'a flight above the conditions of the standing authorisation needs a request',
  aboveStanding.authorizations.length,
  1
);

/* ── Flown track against the authorised volume ───────────────────────── */

/* The samples sit inside the SQUARE of the mission, near Zurich. */
const CONFORM_SAMPLES = {
  t: [0, 600, 1200, 1800],
  lon: [8.545, 8.548, 8.552, 8.55],
  lat: [47.375, 47.378, 47.382, 47.376],
  agl: [10, 118, 119, 60],
  d: [0, 400, 900, 1300]
};
const inVolume = OperationsRules.deviationCheck(MISSION, CTX, CONFORM_SAMPLES);
eq('a track inside the volume is conform', inVolume.status, 'CONFORM');
eq('the peak height of the track is reported', inVolume.stats.maxAgl, 119);

const OUTSIDE_SAMPLES = {
  t: [0, 600, 1200],
  lon: [8.545, 8.6, 8.601],
  lat: [47.375, 47.378, 47.379],
  agl: [10, 118, 119],
  d: [0, 400, 900]
};
const outOfVolume = OperationsRules.deviationCheck(MISSION, CTX, OUTSIDE_SAMPLES);
eq('a track outside the volume is a deviation', outOfVolume.status, 'DEVIATION');
check(
  'the footprint deviation is reported',
  outOfVolume.deviations.some((d) => d.code === 'FOOTPRINT')
);

const HIGH_SAMPLES = {
  t: [0, 600, 1200],
  lon: [8.545, 8.548, 8.552],
  lat: [47.375, 47.378, 47.382],
  agl: [10, 145, 150],
  d: [0, 400, 900]
};
const tooHigh = OperationsRules.deviationCheck(MISSION, CTX, HIGH_SAMPLES);
eq('a track above the ceiling is a deviation', tooHigh.status, 'DEVIATION');
check(
  'the ceiling deviation is reported',
  tooHigh.deviations.some((d) => d.code === 'CEILING')
);

const noTrack = OperationsRules.deviationCheck(MISSION, CTX, null);
eq('a flight without a track has no verdict', noTrack.status, 'NO_DATA');

/* ── Report ────────────────────────────────────────────────────────── */

console.log('');
if (failures.length) {
  console.error('FAILED ' + failures.length + ' of ' + (passed + failures.length) + ' checks:');
  failures.forEach((f) => console.error('  x ' + f));
  process.exit(1);
}
console.log('OK — ' + passed + ' checks passed (OperationsRules).');
