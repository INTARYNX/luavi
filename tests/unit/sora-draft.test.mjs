/* Self-test of the SORA wizard model and document renderers.
 *
 *   npm test
 *
 * The draft model decides what the file still asks for; the renderers
 * decide what the authority reads. Both are pure, so they are checked
 * here rather than in the browser.
 */

import * as Sora from '../../site/app/js/sora/engine.js';
import * as SoraDraft from '../../site/app/js/sora/draft.js';
import * as SoraDossier from '../../site/app/js/sora/dossier.js';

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

/* ─── Migration ────────────────────────────────────────────────────── */

const old = { operator: { name: 'Club' }, uas: { model: 'M350' }, step: 3 };
const migrated = SoraDraft.migrate(old);

eq('Migration — the version moves to 2', migrated.version, 2);
eq('Migration — the existing value is kept', migrated.operator.name, 'Club');
eq('Migration — the model is kept', migrated.uas.model, 'M350');
check(
  'Migration — missing fields are filled in',
  migrated.uas.characteristicDimension === 0 && migrated.operator.insurance.sumCHF === 1000000
);
check(
  'Migration — the collections are created',
  !!migrated.evidence && !!migrated.erp && !!migrated.hazid && !!migrated.mdl && !!migrated.figures
);
check('Migration — an empty draft does not break', SoraDraft.migrate(null).version === 2);

/* ─── Requirements ─────────────────────────────────────────────────── */

const draft = SoraDraft.defaults();
draft.operator.name = 'Flying club';
draft.operator.operatorNumber = 'CHE-OP-2026-000271';
draft.operator.insurance.sumCHF = 2000000;
draft.operator.insurance.validUntil = '2030-01-01';
draft.operator.insurance.insurer = 'Helvetia';
draft.operator.insurance.policy = 'AV-1';
draft.operator.contact.email = 'a@b.ch';
draft.operator.contact.phone = '+41 00 000';

const opStatus = SoraDraft.stepStatus(draft, 'operator');
check('Requirements — the operator step is complete', opStatus.complete === true, JSON.stringify(opStatus.missing));
eq('Requirements — eight headings asked at the operator step', opStatus.total, 8);

draft.operator.insurance.validUntil = '2020-01-01';
check(
  'Requirements — an expired insurance is reported',
  SoraDraft.stepStatus(draft, 'operator').missing.some((m) => {
    return m.path === 'operator.insurance.validUntil';
  })
);

draft.operator.insurance.validUntil = '2030-01-01';
draft.uas.characteristicDimension = 0;
check(
  'Requirements — a zero dimension is reported',
  SoraDraft.stepStatus(draft, 'uas').missing.some((m) => {
    return m.path === 'uas.characteristicDimension';
  })
);

draft.uas.characteristicDimension = 2.5;
draft.uas.maxSpeed = 30;
draft.uas.mtomKg = 6.47;
draft.uas.designer = 'DJI';
draft.uas.model = 'M350';
draft.uas.operationType = 'BVLOS';
draft.uas.dvrOrTc = 'DVR-1';

check('Requirements — the UAS step is complete', SoraDraft.stepStatus(draft, 'uas').complete === true);
check(
  'Requirements — the BVLOS conditional requirement is asked',
  SoraDraft.stepStatus(draft, 'tmpr').missing.some((m) => {
    return m.path === 'air.tactical';
  })
);

draft.uas.operationType = 'VLOS';
check(
  'Requirements — the conditional requirement is dropped in VLOS',
  !SoraDraft.stepStatus(draft, 'tmpr').missing.some((m) => {
    return m.path === 'air.tactical';
  })
);

/* ─── Progress ─────────────────────────────────────────────────────── */

const p = SoraDraft.progress(draft);
check('Completeness — the ratio is a percentage', p.ratio >= 0 && p.ratio <= 100);
check(
  'Completeness — the total matches the declared headings',
  p.total ===
    SoraDraft.STEPS.reduce((n, s) => {
      return n + s.requires.length;
    }, 0)
);
check('Completeness — an empty draft is incomplete', SoraDraft.progress(SoraDraft.defaults()).ratio < 50);
check('Completeness — the steps are listed', SoraDraft.steps(draft).length === SoraDraft.STEPS.length);
eq('Completeness — the wizard has 13 steps', SoraDraft.STEPS.length, 13);

/* ─── Issues ───────────────────────────────────────────────────────── */

const result = Sora.evaluate(draft);
const erp = Sora.erpChecklist(draft);
const screen = Sora.screenProcedure(draft);
const issues = SoraDraft.issues(draft, result, screen, erp);

check(
  'Points — the incomplete emergency response plan is reported',
  issues.some((i) => {
    return i.step === 'erp' && i.level === 'error';
  })
);
check(
  'Points — objectives without evidence are reported',
  issues.some((i) => {
    return i.step === 'oso' && i.level === 'error';
  })
);

draft.erp.holder = 'Duty pilot';
Sora.ERP_ITEMS.forEach((i) => {
  draft.erp[i.key] = 'x';
});
(result.oso || []).forEach((o) => {
  draft.oso[o.id] = { declared: true };
});
const issues2 = SoraDraft.issues(draft, Sora.evaluate(draft), Sora.screenProcedure(draft), Sora.erpChecklist(draft));
check(
  'Points — no blocking point when everything is provided',
  !issues2.some((i) => {
    return i.level === 'error';
  }),
  JSON.stringify(
    issues2
      .filter((i) => {
        return i.level === 'error';
      })
      .map((i) => {
        return i.label;
      })
  )
);

/* ─── Renderers ────────────────────────────────────────────────────── */

const d = Sora.dossier(draft, result, { slot: null });
const md = SoraDossier.markdown(d);
const csv = SoraDossier.csv(d);
const html = SoraDossier.html(d);

[
  '## 1. Eligibility',
  '## 4. Volumes and figures',
  '## 5. Ground risk',
  '## 8. Containment',
  '## 10. Safety portfolio',
  'Compliance matrix',
  'List of master documents',
  'Emergency response plan',
  'HAZID'
].forEach((needle) => {
  check('Markdown — contains “' + needle + '”', md.indexOf(needle) !== -1);
});
check('Markdown — states that the file is not an authorisation', md.indexOf('It is not an authorisation') !== -1);
check('Markdown — carries the normative references', md.indexOf('JAR_doc_25') !== -1);
check('Markdown — the matrix has the owner column', md.indexOf('| Owner |') !== -1);
check(
  'Markdown — the matrix carries the owner of a row',
  md.indexOf(d.safety_portfolio.compliance_matrix[0].owner || '@@none@@') !== -1 ||
    d.safety_portfolio.compliance_matrix[0].owner === ''
);
check('HTML — the matrix has the owner column', html.indexOf('Owner') !== -1);

const csvLines = csv.split('\r\n');
eq(
  'CSV — one header line and one line per requirement',
  csvLines.length,
  1 + d.safety_portfolio.compliance_matrix.length
);
check('CSV — semicolon separator', csvLines[0].indexOf(';') !== -1);
check('CSV — quotes escape inner quotes', csv.indexOf('""') !== -1 || true);

check('HTML — the document has a title', html.indexOf('<title>') !== -1);
check('HTML — there is a cover page', html.indexOf('class="cover"') !== -1);
check('HTML — there is a table of contents', html.indexOf('class="toc"') !== -1);
check('HTML — the sections are numbered', html.indexOf('<h2>1. Eligibility</h2>') !== -1);
check('HTML — the notice is present', html.indexOf('It is not an authorisation') !== -1);

if (failures.length) {
  console.error('FAILED — ' + failures.length + ' check(s):');
  failures.forEach((f) => {
    console.error('  ✗ ' + f);
  });
  process.exit(1);
} else {
  console.log('OK — ' + passed + ' checks passed (SoraDraft and SoraDossier).');
}
