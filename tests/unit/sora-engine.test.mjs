/* Self-test of the SORA 2.5 engine (sora.js).
 *
 * The engine is pure JavaScript with no DOM dependency, so it can be run
 * under Node without a browser. Run it from the repository root:
 *
 *   npm test
 *
 * The cases below are the normative values the wizard puts in the file
 * submitted to the OFAC. They are read from the JARUS SORA Main Body 2.5
 * (JAR_doc_25, Tables 2 to 14) and from FOCA-UAS-GM-SORA2.5 (ISS 03/REV 01).
 * If a table is mistyped, the authority reading the dossier is the one
 * who finds out; these assertions are here so that it does not happen.
 */

import * as Sora from '../../site/app/js/sora/engine.js';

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

/* A mission with the given overrides, so each case states only what it
   tests. */
function input(over) {
  const base = Sora.defaults();
  base.operator.name = 'Flying club';
  base.operator.operatorNumber = 'CHE-OP-2026-004271';
  base.operator.insurance.sumCHF = 1000000;
  base.operator.insurance.validUntil = '2030-12-31';
  base.uas.characteristicDimension = 0.9;
  base.uas.maxSpeed = 20;
  base.uas.mtomKg = 0.9;
  base.uas.operationType = 'VLOS';
  base.ground.band = 'lt500';
  return deepMerge(base, over || {});
}

function deepMerge(a, b) {
  Object.keys(b).forEach((k) => {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') {
      deepMerge(a[k], b[k]);
    } else {
      a[k] = b[k];
    }
  });
  return a;
}

/* ─── Table 2: intrinsic ground risk class ──────────────────────────── */

const t2 = input({ uas: { characteristicDimension: 0.9, maxSpeed: 20, mtomKg: 0.9 }, ground: { band: 'lt500' } });
eq('Table 2 — column 1 m, band < 500 → iGRC 4', Sora.evaluate(t2).igrc.value, 4);

eq(
  'Table 2 — column 3 m, band < 500 → iGRC 5',
  Sora.evaluate(input({ uas: { characteristicDimension: 2.5, maxSpeed: 30, mtomKg: 1.2 }, ground: { band: 'lt500' } }))
    .igrc.value,
  5
);

eq(
  'Table 2 — column 8 m, band < 5 000 → iGRC 7',
  Sora.evaluate(input({ uas: { characteristicDimension: 5, maxSpeed: 60, mtomKg: 4 }, ground: { band: 'lt5000' } }))
    .igrc.value,
  7
);

eq(
  'Table 2 — column 20 m, band < 50 000 → iGRC 9',
  Sora.evaluate(input({ uas: { characteristicDimension: 12, maxSpeed: 100, mtomKg: 15 }, ground: { band: 'lt50000' } }))
    .igrc.value,
  9
);

eq(
  'Table 2 — controlled ground, column 8 m → iGRC 2',
  Sora.evaluate(input({ uas: { characteristicDimension: 5, maxSpeed: 60, mtomKg: 4 }, ground: { band: 'cga' } })).igrc
    .value,
  2
);

eq(
  'Table 2 — rule 250 g / 25 m/s → iGRC 1 whatever the density',
  Sora.evaluate(
    input({ uas: { characteristicDimension: 0.25, maxSpeed: 20, mtomKg: 0.25 }, ground: { band: 'gt50000' } })
  ).igrc.value,
  1
);

check(
  'Table 2 — grey cell (> 50 000 inhab./km² in column 8 m) outside SORA scope',
  Sora.evaluate(input({ uas: { characteristicDimension: 5, maxSpeed: 60, mtomKg: 4 }, ground: { band: 'gt50000' } }))
    .igrc.outOfScope === true
);

check(
  'Table 2 — dimension above 40 m outside SORA scope',
  Sora.evaluate(input({ uas: { characteristicDimension: 45, maxSpeed: 100, mtomKg: 60 } })).igrc.outOfScope === true
);

check(
  'Table 2 — speed above the column ceiling, column escalated',
  Sora.evaluate(input({ uas: { characteristicDimension: 2.5, maxSpeed: 40, mtomKg: 1.2 }, ground: { band: 'lt500' } }))
    .igrc.value === 6,
  'column 8 m expected (band < 500 → 6)'
);

/* ─── Table 5: ground risk mitigations ─────────────────────────────── */

eq(
  'Table 5 — M1(A) medium : credit 2',
  Sora.evaluate(input({ ground: { mitigations: { M1A: 'medium' } } })).fgrc.applied[0].credit,
  2
);

eq(
  'Table 5 — M1(C) low : credit 1',
  Sora.evaluate(input({ ground: { mitigations: { M1C: 'low' } } })).fgrc.applied[0].credit,
  1
);

eq(
  'Table 5 — M2 high : credit 2',
  Sora.evaluate(input({ ground: { mitigations: { M2: 'high' } } })).fgrc.applied[0].credit,
  2
);

eq(
  'Table 5 — iGRC 4 minus M1(A) medium → GRC 2',
  Sora.evaluate(input({ ground: { mitigations: { M1A: 'medium' } } })).fgrc.value,
  2
);

check(
  'Table 5 — M1(A) medium cannot be combined with M1(B)',
  Sora.evaluate(input({ ground: { mitigations: { M1A: 'medium', M1B: 'medium' } } })).warnings.some((w) => {
    return w.indexOf('M1(A)') !== -1 && w.indexOf('M1(B)') !== -1;
  })
);

check(
  'Table 5 — floor of the applicable column applied',
  Sora.evaluate(
    input({
      uas: { characteristicDimension: 5, maxSpeed: 60, mtomKg: 4 },
      ground: { band: 'cga', mitigations: { M1A: 'medium', M1B: 'medium' } }
    })
  ).fgrc.value === 2,
  'iGRC 2 minus 3 credits, floor 2 en column 8 m'
);

check(
  'Table 5 — GRC above 7 outside SORA scope',
  Sora.evaluate(input({ uas: { characteristicDimension: 5, maxSpeed: 60, mtomKg: 4 }, ground: { band: 'lt50000' } }))
    .fgrc.outOfScope === true
);

/* ─── Table 7: SAIL ────────────────────────────────────────────────── */

/* Each case names the inputs that produce the GRC it tests, so the
   expectation is read from Table 7 and not from a computed value. */
function sailCase(uas, mitigations, arc, band) {
  const r = Sora.evaluate(
    input({
      uas,
      ground: { band: band || 'lt500', mitigations },
      air: { iarc: arc }
    })
  );
  return { grc: r.fgrc.value, sail: r.sail.sail };
}

const UAS_SMALL = { characteristicDimension: 0.9, maxSpeed: 20, mtomKg: 0.9 };
const UAS_3M = { characteristicDimension: 2.5, maxSpeed: 30, mtomKg: 1.2 };
const UAS_8M = { characteristicDimension: 5, maxSpeed: 60, mtomKg: 4 };

eq('Table 7 — GRC 2, ARC-a → SAIL I', sailCase(UAS_SMALL, { M1A: 'medium' }, 'a').sail, 'I');
eq('Table 7 — GRC 2, ARC-d → SAIL VI', sailCase(UAS_SMALL, { M1A: 'medium' }, 'd').sail, 'VI');
eq('Table 7 — GRC 3, ARC-a → SAIL II', sailCase(UAS_SMALL, { M1A: 'low' }, 'a').sail, 'II');
eq('Table 7 — GRC 3, ARC-b → SAIL II', sailCase(UAS_SMALL, { M1A: 'low' }, 'b').sail, 'II');
eq('Table 7 — GRC 3, ARC-c → SAIL IV', sailCase(UAS_SMALL, { M1A: 'low' }, 'c').sail, 'IV');
eq('Table 7 — GRC 4, ARC-a → SAIL III', sailCase(UAS_SMALL, {}, 'a').sail, 'III');
eq('Table 7 — GRC 4, ARC-b → SAIL III', sailCase(UAS_SMALL, {}, 'b').sail, 'III');
eq('Table 7 — GRC 4, ARC-c → SAIL IV', sailCase(UAS_SMALL, {}, 'c').sail, 'IV');
eq('Table 7 — GRC 5, ARC-a → SAIL IV', sailCase(UAS_3M, {}, 'a').sail, 'IV');
eq('Table 7 — GRC 5, ARC-d → SAIL VI', sailCase(UAS_3M, {}, 'd').sail, 'VI');
eq('Table 7 — GRC 6, ARC-b → SAIL V', sailCase(UAS_8M, {}, 'b').sail, 'V');
eq('Table 7 — GRC 6, ARC-c → SAIL V', sailCase(UAS_8M, {}, 'c').sail, 'V');
eq('Table 7 — GRC 7, ARC-a → SAIL VI', sailCase(UAS_8M, {}, 'a', 'lt5000').sail, 'VI');
eq('Table 7 — check: the GRC of the previous case is 7', sailCase(UAS_8M, {}, 'a', 'lt5000').grc, 7);
eq('Table 7 — GRC 6, ARC-d → SAIL VI', sailCase(UAS_8M, {}, 'd').sail, 'VI');
/* ─── Table 6: TMPR ────────────────────────────────────────────────── */

eq('Table 6 — ARC-d → TMPR High', Sora.TMPR_BY_ARC.d.level, 'High');
eq('Table 6 — ARC-c → TMPR Medium', Sora.TMPR_BY_ARC.c.level, 'Medium');
eq('Table 6 — ARC-b → TMPR Low', Sora.TMPR_BY_ARC.b.level, 'Low');
eq('Table 6 — ARC-a → no TMPR', Sora.TMPR_BY_ARC.a.level, 'None');

check(
  'Step #6 — in VLOS, VLOS is an acceptable mitigation for every ARC class',
  Sora.evaluate(input({ air: { iarc: 'd' } })).tmpr.required === false
);

check(
  'Step #6 — in BVLOS, the TMPR applies',
  Sora.evaluate(input({ uas: { operationType: 'BVLOS' }, air: { iarc: 'd' } })).tmpr.required === true &&
    Sora.evaluate(input({ uas: { operationType: 'BVLOS' }, air: { iarc: 'd' } })).tmpr.level === 'High'
);

/* ─── Step #5: strategic mitigations ───────────────────────────────── */

eq(
  'Step #5 — airspace observer: ARC reduced by one level',
  Sora.evaluate(input({ air: { iarc: 'c', mitigations: { vlosObserver: true } } })).arc.rarc,
  'b'
);

eq(
  'Step #5 — the reduction does not go below ARC-a',
  Sora.evaluate(input({ air: { iarc: 'a', mitigations: { vlosObserver: true } } })).arc.rarc,
  'a'
);

eq(
  'Step #5 — in BVLOS, the airspace observer does not reduce the ARC',
  Sora.evaluate(input({ uas: { operationType: 'BVLOS' }, air: { iarc: 'c', mitigations: { vlosObserver: true } } })).arc
    .rarc,
  'c'
);

/* ─── Tables 8-13: containment ─────────────────────────────────────── */

/* The containment tables are read cell by cell: the value depends on
   the SAIL row, the operational limits of the column and the dimension
   of the UAS. */
function cell(tableId, columnIndex, sail) {
  const t = Sora.CONTAINMENT_TABLES.filter((x) => {
    return x.id === tableId;
  })[0];
  return t.columns[columnIndex].values[sail];
}

eq('Table 8 — 1 m, SAIL I, column 1 → High', cell('T8', 0, 'I'), 'High');
eq('Table 8 — 1 m, SAIL I, column 2 → Medium', cell('T8', 1, 'I'), 'Medium');
eq('Table 8 — 1 m, SAIL I, column 3 → Low', cell('T8', 2, 'I'), 'Low');
eq('Table 8 — 1 m, SAIL III, column 1 → Medium', cell('T8', 0, 'III'), 'Medium');
eq('Table 9 — 3 m with shelter, SAIL II, column 2 → High', cell('T9', 1, 'II'), 'High');
eq('Table 9 — 3 m with shelter, SAIL III, column 2 → Medium', cell('T9', 1, 'III'), 'Medium');
eq('Table 9 — 3 m with shelter, SAIL II, column 1 → out of scope', cell('T9', 0, 'II'), null);
eq('Table 9 — 3 m with shelter, SAIL IV, column 1 → Medium', cell('T9', 0, 'IV'), 'Medium');
eq('Table 10 — 3 m without shelter, SAIL II, column 2 → High', cell('T10', 1, 'II'), 'High');
eq('Table 10 — 3 m without shelter, SAIL II, column 1 → out of scope', cell('T10', 0, 'II'), null);
eq('Table 10 — 3 m without shelter, SAIL IV, column 1 → Medium', cell('T10', 0, 'IV'), 'Medium');
eq('Table 11 — 8 m, SAIL VI, column 1 → Low', cell('T11', 0, 'VI'), 'Low');
eq('Table 11 — 8 m, SAIL I, column 1 → out of scope', cell('T11', 0, 'I'), null);
eq('Table 11 — 8 m, SAIL I, column 3 → High', cell('T11', 2, 'I'), 'High');
eq('Table 12 — 20 m, SAIL VI, column 1 → Medium', cell('T12', 0, 'VI'), 'Medium');
eq('Table 12 — 20 m, SAIL I, column 1 → out of scope', cell('T12', 0, 'I'), null);
eq('Table 12 — 20 m, SAIL I, column 4 → High', cell('T12', 3, 'I'), 'High');
eq('Table 13 — 40 m, SAIL II, column 1 → out of scope', cell('T13', 0, 'II'), null);
eq('Table 13 — 40 m, SAIL III, column 5 → Medium', cell('T13', 4, 'III'), 'Medium');
eq('Table 13 — 40 m, SAIL I, column 5 → High', cell('T13', 4, 'I'), 'High');

/* The table is chosen from the dimension, the speed and the shelter
   assumption; the level comes from the SAIL of the operation. */
const cont = Sora.evaluate(
  input({
    uas: { characteristicDimension: 2.5, maxSpeed: 30, mtomKg: 1.2 },
    ground: { band: 'lt500', mitigations: { M1A: 'medium' }, adjacent: { columnIndex: 1, shelterApplicable: false } },
    air: { iarc: 'a' }
  })
).containment;

eq(
  'Step #8 — GRC 3 and ARC-a give SAIL II',
  Sora.evaluate(
    input({
      uas: { characteristicDimension: 2.5, maxSpeed: 30, mtomKg: 1.2 },
      ground: { band: 'lt500', mitigations: { M1A: 'medium' } },
      air: { iarc: 'a' }
    })
  ).sail.sail,
  'II'
);
eq('Step #8 — table 10 retained without sheltering assumption', cont.tableId, 'T10');
eq('Step #8 — High robustness in SAIL II (column 2 of table 10)', cont.level, 'High');
eq(
  'Step #8 — operational limits carried into the file',
  cont.limits.density + ' / ' + cont.limits.assembly,
  '< 50 000 / 40k to 400k'
);

check(
  'Step #8 — UAS de minus de 250 g : confinement low, sans limite en zone adjacente',
  Sora.evaluate(input({ uas: { characteristicDimension: 0.25, maxSpeed: 20, mtomKg: 0.249 } })).containment.level ===
    'Low'
);

eq('Step #8 — adjacent area: distance covered in 3 minutes, bounded to 5 km', Sora.adjacentAreaKm(10), 5);

eq('Step #8 — adjacent area: JARUS example (30 m/s → 5.4 km)', Sora.adjacentAreaKm(30), 5.4);

eq('Step #8 — adjacent area: bounded to 35 km', Sora.adjacentAreaKm(200), 35);

/* ─── Table 14: operational safety objectives ──────────────────────── */

const oso = (id, sail) =>
  Sora.osoList(sail).filter((o) => {
    return o.id === id;
  })[0].robustness;

eq('Table 14 — OSO#01 in SAIL I → NR', oso('OSO#01', 'I'), 'NR');
eq('Table 14 — OSO#01 in SAIL III → M', oso('OSO#01', 'III'), 'M');
eq('Table 14 — OSO#04 in SAIL III → NR', oso('OSO#04', 'III'), 'NR');
eq('Table 14 — OSO#04 in SAIL IV → L', oso('OSO#04', 'IV'), 'L');
eq('Table 14 — OSO#05 in SAIL II → NR', oso('OSO#05', 'II'), 'NR');
eq('Table 14 — OSO#08 in SAIL I → L', oso('OSO#08', 'I'), 'L');
eq('Table 14 — OSO#08 in SAIL III → H', oso('OSO#08', 'III'), 'H');
eq('Table 14 — OSO#18 in SAIL III → L', oso('OSO#18', 'III'), 'L');
eq('Table 14 — OSO#24 in SAIL III → M', oso('OSO#24', 'III'), 'M');
eq('Table 14 — OSO#24 in SAIL I → NR', oso('OSO#24', 'I'), 'NR');

eq('Table 14 — 17 safety objectives in total', Sora.OSOS.length, 17);

/* ─── Regressions found against the source texts ────────────────── */

(function () {
  const oso = (sail, id) => Sora.osoList(sail).find((o) => o.id === id).robustness;
  eq('Table 14 — OSO#19 in SAIL V', oso('V', 'OSO#19'), 'M');
  eq('Table 14 — OSO#20 in SAIL V', oso('V', 'OSO#20'), 'M');
  eq('Table 14 — OSO#19 in SAIL VI', oso('VI', 'OSO#19'), 'H');
  eq(
    'VLOS does not reduce an ARC-b to ARC-a',
    Sora.computeArc(input({ uas: { operationType: 'VLOS' }, air: { iarc: 'b', mitigations: { vlosObserver: true } } }))
      .rarc,
    'b'
  );
  const igrc = { value: 4, floor: 3, outOfScope: false };
  eq(
    'M2 may go below the column floor',
    Sora.computeFgrc(igrc, { mitigations: { M1A: 'medium', M2: 'high' } }).value,
    1
  );
  eq('M1 stays bounded by the floor', Sora.computeFgrc(igrc, { mitigations: { M1A: 'medium', M1C: 'low' } }).value, 3);
  eq(
    'M1(B) not combined with M1(A) medium',
    Sora.computeFgrc({ value: 8, floor: 3, outOfScope: false }, { mitigations: { M1A: 'medium', M1B: 'high' } }).value,
    6
  );
})();

/* ─── Procedure screening ───────────────────────────────────────── */

check(
  'Screening — a BVLOS operation over uncontrolled ground falls under SORA',
  Sora.screenProcedure(
    input({
      uas: { operationType: 'BVLOS' },
      ground: { band: 'lt50000' },
      conops: { controlledGroundArea: false }
    })
  ).soraRequired === true
);

check(
  'Screening — BVLOS over controlled ground may fall under STS-02, never STS-01',
  (function () {
    const k = Sora.screenProcedure(
      input({ uas: { operationType: 'BVLOS' }, conops: { controlledGroundArea: true } })
    ).candidates.map((c) => {
      return c.key;
    });
    return k.includes('sts02') && !k.includes('sts01');
  })()
);

check(
  'Screening — VLOS over controlled ground may fall under STS-01',
  Sora.screenProcedure(
    input({ uas: { operationType: 'VLOS' }, conops: { controlledGroundArea: true } })
  ).candidates.some((c) => {
    return c.key === 'sts01';
  })
);

check(
  'Screening — VLOS over uncontrolled ground falls under SORA',
  Sora.screenProcedure(input({ uas: { operationType: 'VLOS' }, conops: { controlledGroundArea: false } }))
    .soraRequired === true
);

check(
  'Screening — overflying an assembly of people excludes the standard procedures',
  Sora.screenProcedure(input({ airspace: { overPeople: true } })).soraRequired === true
);

check(
  'Screening — the alternative procedure cites its source',
  (function () {
    const s = Sora.screenProcedure(input({ airspace: { overPeople: true } }));
    return (
      s.excluded.length === Sora.PROCEDURES.length &&
      s.excluded.every((e) => {
        return !!e.ref;
      })
    );
  })()
);

/* ─── Volumes, figures, ERP, HAZID, MDL ──────────────────────────── */

const vol = Sora.volumes(
  input({
    conops: {
      flightGeography: { areaKm2: 1.2, maxAltAgl: 120 },
      contingency: { altBufferM: 30, horizBufferM: 60 },
      groundRiskBufferM: 60
    }
  }),
  Sora.evaluate(
    input({
      uas: { characteristicDimension: 2.5, maxSpeed: 30, mtomKg: 1.2 }
    })
  )
);

eq('Volumes — operational volume ceiling = ceiling + vertical contingency', vol.operational_volume.ceiling_m, 150);
eq('Volumes — iGRC footprint = ground risk buffer', vol.igrc_footprint.extent_m, 60);
eq('Volumes — six figures expected', vol.figures.length, 6);
check(
  'Volumes — a figure without reference is marked “to be attached”',
  vol.figures.every((f) => {
    return f.status === 'To be attached';
  })
);

const erp = Sora.erpChecklist(input({ erp: { holder: 'Duty remote pilot' } }));
eq('ERP — eight items', erp.items.length, 8);
check('ERP — incomplete while items are missing', erp.complete === false);
check('ERP — the emergency response plan is referenced', /ERP/.test(erp.ref));

const haz = Sora.hazidMatrix(
  input({ hazid: { traffic: { mitigation: 'Observation and avoidance', severity: 'Majeur' } } })
);
eq('HAZID — eight airspace hazards', haz.length, 8);
check('HAZID — a treated hazard is marked “addressed”', haz[0].status === 'Addressed');
check('HAZID — an untreated hazard is marked “to be addressed”', haz[1].status === 'To be addressed');

const mdl = Sora.masterDataList(input({ operator: { name: 'Club' } }));
check(
  'MDL — the list of master documents is present',
  mdl.length >= 9 &&
    mdl.every((d) => {
      return !!d.id;
    })
);

/* ─── Safety case ─────────────────────────────────────────────────── */

const claims = Sora.safetyCase(input({}), Sora.evaluate(input({})));
eq('Safety case — three claims', claims.length, 3);
check(
  'Safety case — each claim carries an argument and evidence',
  claims.every((c) => {
    return !!c.claim && !!c.argument && c.evidence.length > 0;
  })
);
check('Safety case — the ground risk argument cites Table 5', claims[0].argument.indexOf('Table 5') !== -1);

/* ─── File ─────────────────────────────────────────────────────── */

const dossier = Sora.dossier(input({}), Sora.evaluate(input({})), { slot: null });

check('File — part 1 (eligibility) present', !!dossier.admissibility);
check('File — procedure screening present', !!dossier.admissibility.procedure_screening);
check('File — UAS and volume parts present', !!dossier.operator_and_uas && !!dossier.volumes);
check('File — safety portfolio present', !!dossier.safety_portfolio);
check('File — safety claims present', dossier.safety_portfolio.safety_claims.length === 3);
check('File — emergency response plan present', !!dossier.safety_portfolio.emergency_response_plan);
check('File — HAZID present', dossier.safety_portfolio.airspace_hazards.length === 8);
check('File — compliance matrix not empty', dossier.safety_portfolio.compliance_matrix.length > 0);
check(
  'File — every row of the matrix has a reference',
  dossier.safety_portfolio.compliance_matrix.every((r) => {
    return !!r.reference;
  })
);
check('File — list of master documents present', dossier.safety_portfolio.master_data_list.length >= 9);
check('File — the six eligibility checks are present', dossier.admissibility.checks.length === 6);
check(
  'File — it is stated that the file is not an authorisation',
  dossier.notice.indexOf('It is not an authorisation') !== -1
);
check(
  'File — the normative references are cited',
  dossier.meta.references.some((r) => {
    return r.indexOf('JAR_doc_25') !== -1;
  }) &&
    dossier.meta.references.some((r) => {
      return r.indexOf('FOCA-UAS-GM-SORA2.5') !== -1;
    })
);

/* ─── Blocking points ─────────────────────────────────────────────── */

check(
  'Blocking — UAS operator number missing',
  Sora.evaluate(input({ operator: { operatorNumber: '' } })).blockers.some((b) => {
    return b.code === 'OP-NO';
  })
);

check(
  'Blocking — insurance below CHF 1,000,000',
  Sora.evaluate(input({ operator: { insurance: { sumCHF: 500000 } } })).blockers.some((b) => {
    return b.code === 'INS-LOW';
  })
);

check(
  'Blocking — HAZID missing in BVLOS',
  Sora.evaluate(input({ uas: { operationType: 'BVLOS' } })).blockers.some((b) => {
    return b.code === 'HAZID';
  })
);

check(
  'No blocking — complete and compliant file on the reference data',
  Sora.evaluate(input({})).blockers.length === 0,
  JSON.stringify(
    Sora.evaluate(input({})).blockers.map((b) => {
      return b.code;
    })
  )
);

if (failures.length) {
  console.error('FAILED — ' + failures.length + ' check(s):');
  failures.forEach((f) => {
    console.error('  ✗ ' + f);
  });
  process.exit(1);
} else {
  console.log('OK — ' + passed + ' checks passed (Sora SORA 2.5).');
}
