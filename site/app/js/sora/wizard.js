/* SoraUI — the SORA 2.5 wizard of Operations.

   The wizard walks the thirteen steps of the method and produces the
   file the OFAC expects. Three things shape the screen:

     the completion    what the file still asks for, step by step
     the derivation    every value with the table it comes from
     the shortfalls    what the authority will refuse as it stands

   The draft lives in the module state, the rules live in Sora, the
   completion rules in SoraDraft, the documents in SoraDossier. */

import { t } from '../shared/i18n.js';
import * as OperationsData from '../operations/data.js';
import * as OperationsRules from '../operations/rules.js';
import * as OperationsUI from '../operations/ui.js';
import { labelCells } from '../operations/context.js';
import * as Sora from './engine.js';
import * as SoraDraft from './draft.js';
import * as SoraDossier from './dossier.js';

function $(sel, root) {
  return (root || document).querySelector(sel);
}
function $$(sel, root) {
  return Array.prototype.slice.call((root || document).querySelectorAll(sel));
}

function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function num(v) {
  const n = Number(v);
  return isFinite(n) ? n : 0;
}

let state = null;
const cur = { step: 0, draft: null, result: null, screen: null, erp: null, issues: [] };

/* ── State ──────────────────────────────────────────────────────── */

function load() {
  state = OperationsData.load();
  const stored = state.sora || null;
  /* A draft written by the first version of the wizard is read as it stands. */
  cur.draft = SoraDraft.migrate(stored ? stored.draft || stored.input || null : null);
  inheritOperator(cur.draft.operator, state.operator || {});
  cur.step = stored && typeof stored.step === 'number' ? stored.step : 0;
  if (cur.step < 0 || cur.step >= SoraDraft.STEPS.length) cur.step = 0;
  recompute();
}

/* The operator is entered once: the draft takes what it does not have yet. */
function inheritOperator(d, op) {
  const take = function (to, from, keys) {
    keys.forEach((k) => {
      if (!to[k] && from && from[k]) to[k] = from[k];
    });
  };
  if (!d.insurance.insurer && op.insurance && op.insurance.sumCHF) d.insurance.sumCHF = op.insurance.sumCHF;
  take(d, op, ['name', 'operatorNumber', 'uid']);
  take(d.insurance, op.insurance, ['insurer', 'policy', 'validUntil']);
  take(d.contact, { name: op.name, email: op.email, phone: op.phone }, ['name', 'email', 'phone']);
}

function persist() {
  state.sora = {
    version: SoraDraft.VERSION,
    draft: cur.draft,
    step: cur.step,
    updatedAt: new Date().toISOString()
  };
  OperationsData.save(state);
}

function recompute() {
  cur.result = Sora.evaluate(cur.draft);
  cur.screen = Sora.screenProcedure(cur.draft);
  cur.erp = Sora.erpChecklist(cur.draft);
  cur.issues = SoraDraft.issues(cur.draft, cur.result, cur.screen, cur.erp);
}

/* Some fields change the shape of the step: the mode of operation
   brings the HAZID table, the aircraft dimensions change the table of
   containment, a mitigation changes the derivation. The others only
   change values: the screen is updated in place, so the field being
   typed in keeps the focus. */
const STRUCTURAL = {
  'uas.operationType': 1,
  'uas.characteristicDimension': 1,
  'uas.maxSpeed': 1,
  'uas.mtomKg': 1,
  'ground.band': 1,
  'ground.adjacent.shelterApplicable': 1,
  'ground.adjacent.columnIndex': 1,
  'ground.mitigations.M1A': 1,
  'ground.mitigations.M1B': 1,
  'ground.mitigations.M1C': 1,
  'ground.mitigations.M2': 1,
  'air.iarc': 1,
  'air.mitigations.vlosObserver': 1,
  'air.mitigations.atcAgreement': 1,
  'air.mitigations.restrictedAirspace': 1,
  'airspace.overPeople': 1,
  'airspace.controlledAirspace': 1,
  'airspace.urban': 1,
  'airspace.adjacentUrban': 1,
  'conops.flightGeography.maxAltAgl': 1,
  'conops.groundRiskBufferM': 1,
  'conops.controlledGroundArea': 1,
  'operator.insurance.sumCHF': 1
};

function changed(path) {
  recompute();
  persist();
  if (STRUCTURAL[path]) render();
  else applyLive();
}

/* Refresh what is derived without touching the form. */
function applyLive() {
  const meter = $('#view-sora .meter');
  if (meter) {
    const p = SoraDraft.progress(cur.draft);
    meter.innerHTML =
      '<div class="bar"><i style="width:' +
      p.ratio +
      '%"></i></div>' +
      '<span>' +
      p.ratio +
      ' % — ' +
      p.filled +
      '/' +
      p.total +
      ' rubriques, ' +
      p.openSteps +
      ' ' +
      t('incomplete step(s)') +
      '</span>';
  }
  const side = $('#view-sora .wiz-side');
  if (side) side.innerHTML = resultsPanel();
  const reqBox = $('#view-sora .reqs');
  if (reqBox) {
    const step = SoraDraft.STEPS[cur.step];
    const items = reqBox.querySelectorAll('li');
    step.requires.forEach((req, i) => {
      const li = items[i];
      if (!li) return;
      const ok = SoraDraft.requirementMet(cur.draft, req);
      li.className = ok ? 'ok' : 'miss';
      li.innerHTML =
        '<span class="tick">' +
        (ok ? '✓' : '·') +
        '</span>' +
        esc(req.label) +
        (ok ? '' : ' <em>— ' + t('to be filled in') + '</em>');
    });
  }
  const der = $('#wizDerivation');
  if (der) der.innerHTML = derivationFor(SoraDraft.STEPS[cur.step].key);
}

/* The derivation shown under a step: where the value comes from. */
function derivationFor(key) {
  const r = cur.result;
  if (key === 'ground') {
    return (
      '<b>' +
      t('Derivation') +
      '</b><ul>' +
      '<li>' +
      t('Applicable Table 2 column') +
      ' : <b>' +
      esc(r.igrc.column || '—') +
      '</b> (dimension ' +
      esc(String(num(value('uas.characteristicDimension')))) +
      ' ' +
      t('m, speed') +
      ' ' +
      esc(String(num(value('uas.maxSpeed')))) +
      ' m/s)</li>' +
      '<li>' +
      t('Population band') +
      ' : <b>' +
      esc(r.igrc.bandLabel || '—') +
      '</b></li>' +
      '<li>iGRC : <b>' +
      (r.igrc.value === null ? t('out of scope') : esc(String(r.igrc.value))) +
      '</b></li></ul>'
    );
  }
  if (key === 'mitig') {
    return (
      '<b>' +
      t('Derivation') +
      '</b><ul>' +
      '<li>iGRC : ' +
      esc(String(r.igrc.value === null ? t('out of scope') : r.igrc.value)) +
      '</li>' +
      '<li>' +
      t('Credits applied') +
      ' : ' +
      esc(
        r.fgrc.applied.length
          ? r.fgrc.applied
              .map((m) => {
                return m.key + ' −' + m.credit;
              })
              .join(', ')
          : t('none')
      ) +
      '</li>' +
      '<li>' +
      t('Floor of the Table 2 column') +
      ' : ' +
      esc(String(r.fgrc.floor === null ? '—' : r.fgrc.floor)) +
      '</li>' +
      '<li>' +
      t('Final GRC') +
      ' : <b>' +
      (r.fgrc.value === null ? t('out of scope') : esc(String(r.fgrc.value))) +
      '</b></li></ul>'
    );
  }
  if (key === 'sail') {
    return (
      '<ul>' +
      '<li>' +
      t('Final GRC') +
      ' : <b>' +
      (r.fgrc.value === null ? t('out of scope') : esc(String(r.fgrc.value))) +
      '</b> (ligne ' +
      esc(r.sail.row || '—') +
      ')</li>' +
      '<li>' +
      t('Residual ARC') +
      ' : <b>ARC-' +
      esc(String(r.arc.rarc).toUpperCase()) +
      '</b> (colonne ' +
      esc(r.sail.column || '—') +
      ')</li>' +
      '<li>SAIL : <b>' +
      (r.sail.sail ? esc(r.sail.sail) : t('cannot be determined')) +
      '</b></li></ul>'
    );
  }
  if (key === 'tmpr') {
    return (
      '<ul>' +
      '<li>' +
      t('Residual ARC') +
      ' : <b>ARC-' +
      esc(String(r.arc.rarc).toUpperCase()) +
      '</b></li>' +
      '<li>TMPR : <b>' +
      esc(r.tmpr.level) +
      '</b> — robustesse ' +
      esc(r.tmpr.robustness) +
      '</li>' +
      '<li>' +
      esc(r.tmpr.note) +
      '</li></ul>'
    );
  }
  if (key === 'erp') {
    return (
      '<b>' +
      t('State') +
      '</b><ul>' +
      '<li>' +
      t('Completeness') +
      ' : <b>' +
      (cur.erp.complete ? t('complete') : esc(cur.erp.missing.length) + ' ' + t('item(s) remaining')) +
      '</b></li>' +
      (cur.erp.missing.length ? '<li>' + esc(cur.erp.missing.join(', ')) + '</li>' : '') +
      '</ul>'
    );
  }
  return '';
}

function dossier() {
  return Sora.dossier(cur.draft, cur.result, { slot: cur.draft.slot });
}

/* ── Form helpers ──────────────────────────────────────────────── */

function value(path) {
  return SoraDraft.get(cur.draft, path);
}

function field(label, path, opts) {
  opts = opts || {};
  const v = value(path);
  const id = 'f-' + path.replace(/\./g, '-');
  let control;
  if (opts.options) {
    control =
      '<select id="' +
      id +
      '" data-path="' +
      path +
      '">' +
      opts.options
        .map((o) => {
          const val = o.value !== undefined ? o.value : o;
          const lbl = o.label !== undefined ? o.label : o;
          return (
            '<option value="' +
            esc(val) +
            '"' +
            (String(v) === String(val) ? ' selected' : '') +
            '>' +
            esc(lbl) +
            '</option>'
          );
        })
        .join('') +
      '</select>';
  } else if (opts.textarea) {
    control =
      '<textarea id="' +
      id +
      '" data-path="' +
      path +
      '" rows="' +
      (opts.rows || 3) +
      '" placeholder="' +
      esc(opts.placeholder || '') +
      '">' +
      esc(v) +
      '</textarea>';
  } else if (opts.check) {
    control =
      '<label class="switch"><input type="checkbox" id="' +
      id +
      '" data-path="' +
      path +
      '"' +
      (v ? ' checked' : '') +
      '><span>' +
      esc(opts.check) +
      '</span></label>';
  } else {
    control =
      '<input id="' +
      id +
      '" data-path="' +
      path +
      '" type="' +
      (opts.type || 'text') +
      '" value="' +
      esc(v === null || v === undefined ? '' : v) +
      '"' +
      (opts.step ? ' step="' + opts.step + '"' : '') +
      (opts.min !== undefined ? ' min="' + opts.min + '"' : '') +
      (opts.max !== undefined ? ' max="' + opts.max + '"' : '') +
      (opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : '') +
      '/>';
  }
  const unit = opts.unit ? '<span class="unit">' + esc(opts.unit) + '</span>' : '';
  const ref = opts.ref ? '<small class="ref">' + esc(opts.ref) + '</small>' : '';
  const hint = opts.hint ? '<small class="hint">' + esc(opts.hint) + '</small>' : '';
  return (
    '<div class="field' +
    (opts.wide ? ' wide' : '') +
    '" style="min-width:' +
    (opts.width || 170) +
    'px">' +
    '<label for="' +
    id +
    '">' +
    esc(label) +
    unit +
    '</label>' +
    control +
    hint +
    ref +
    '</div>'
  );
}

function requirements(key) {
  const st = SoraDraft.stepStatus(cur.draft, key);
  if (!st.total) return '';
  let h = '<div class="reqs"><b>' + t('What this step must provide') + '</b><ul>';
  SoraDraft.stepByKey(key).requires.forEach((req) => {
    const ok = SoraDraft.requirementMet(cur.draft, req);
    h +=
      '<li class="' +
      (ok ? 'ok' : 'miss') +
      '" data-req="' +
      esc(req.path) +
      '"><span class="tick">' +
      (ok ? '✓' : '·') +
      '</span>' +
      esc(req.label) +
      (ok ? '' : ' <em>— ' + t('to be filled in') + '</em>') +
      '</li>';
  });
  h += '</ul></div>';
  return h;
}

/* ── Steps ─────────────────────────────────────────────────────── */

function stepOperator() {
  const screen = cur.screen;
  let h =
    '<p class="lead">' +
    t('First eligibility question: is SORA the applicable procedure?') +
    ' ' +
    t('A standard scenario (STS) or a pre-defined risk assessment (PDRA) is simpler and cheaper') +
    ' — ' +
    t('the authority will ask the same question.') +
    '</p>';
  h +=
    '<div class="screen">' +
    screen.candidates
      .map((c) => {
        return (
          '<div class="cand"><b>' +
          esc(c.label) +
          '</b><span>' +
          esc(c.criteria) +
          '</span><small>' +
          esc(c.ref) +
          '</small></div>'
        );
      })
      .join('') +
    '</div>';
  if (screen.excluded.length) {
    h +=
      '<p class="hint">' +
      t('Ruled out') +
      ' : ' +
      screen.excluded
        .map((c) => {
          return esc(c.label) + ' (' + esc(c.reason) + ')';
        })
        .join(' ; ') +
      '.</p>';
  }
  h +=
    '<div class="wiz-grid">' +
    field(t('Operator name'), 'operator.name', { width: 250 }) +
    field(t('UAS operator number (dLIS)'), 'operator.operatorNumber', {
      width: 220,
      placeholder: t('CHE…'),
      ref: t('FOCA GM §3.2')
    }) +
    field(t('UID number'), 'operator.uid', { width: 160 }) +
    field(t('Insurer'), 'operator.insurance.insurer', { width: 170 }) +
    field(t('Insurance policy'), 'operator.insurance.policy', { width: 130 }) +
    field(t('Sum insured'), 'operator.insurance.sumCHF', {
      type: 'number',
      width: 150,
      min: 0,
      unit: 'CHF',
      hint: t('≥ 1,000,000 for any UAS over 250 g'),
      ref: t('GM CBO §9')
    }) +
    field(t('Insurance valid until'), 'operator.insurance.validUntil', { type: 'date', width: 160 }) +
    field(t('Point of contact'), 'operator.contact.name', { width: 170 }) +
    field('E-mail', 'operator.contact.email', { type: 'email', width: 190 }) +
    field(t('Phone'), 'operator.contact.phone', { width: 150 }) +
    field(t('Billing address'), 'operator.billingAddress', { width: 240 }) +
    field(t('Consultancy'), 'operator.consultant', { width: 200 }) +
    '</div>';
  return h;
}

function stepUas() {
  return (
    '<p class="lead">' +
    t('The characteristic dimension and maximum speed drive the Table 2 column') +
    ' ' +
    t('and the containment table: these are manufacturer characteristics, not operational choices.') +
    '</p><div class="wiz-grid">' +
    field(t('Design organisation'), 'uas.designer', { width: 210 }) +
    field(t('Model'), 'uas.model', { width: 210 }) +
    field(t('Characteristic dimension'), 'uas.characteristicDimension', {
      type: 'number',
      width: 185,
      step: '0.1',
      min: 0,
      unit: 'm',
      hint: t('Wingspan, rotor diameter or distance between blade tips')
    }) +
    field(t('Maximum speed'), 'uas.maxSpeed', {
      type: 'number',
      width: 160,
      step: '0.5',
      min: 0,
      unit: 'm/s',
      hint: t('Maximum commanded speed, not the mission speed')
    }) +
    field('MTOM', 'uas.mtomKg', { type: 'number', width: 130, step: '0.001', min: 0, unit: 'kg' }) +
    field(t('DVR or type certificate'), 'uas.dvrOrTc', { width: 210 }) +
    field(t('Dangerous goods'), 'uas.dg', {
      options: Object.entries(Sora.DANGEROUS_GOODS).map(([value, label]) => ({ value, label })),
      width: 250
    }) +
    field(t('Mode of operation'), 'uas.operationType', {
      options: [
        { value: 'VLOS', label: t('VLOS — visual line of sight') },
        { value: 'EVLOS', label: t('EVLOS — airspace observer') },
        { value: 'BVLOS', label: t('BVLOS — beyond visual line of sight') }
      ],
      width: 230
    }) +
    '</div>'
  );
}

function stepConops() {
  const fg = value('conops.flightGeography') || {};
  const grid = (
    Sora.GRID_SIZE.filter((g) => {
      return num(fg.maxAltAgl) <= g.maxHeight;
    })[0] || Sora.GRID_SIZE[0]
  ).grid;
  const figures = Sora.volumes(cur.draft, cur.result).figures;
  const h =
    '<p class="lead">' +
    t('Step #1: flight geography, contingency volume, ground risk buffer.') +
    ' ' +
    t('The outline comes from the planner; the file carries the drawings (Annex I).') +
    '</p><div class="wiz-grid">' +
    field(t('Type of authorisation'), 'conops.authType', {
      options: [
        { value: 'single', label: t('Single operation') },
        { value: 'recurring', label: t('Recurring operation') },
        { value: 'permanent', label: t('Permanent volume (framework authorisation)') }
      ],
      width: 240
    }) +
    field(t('Flight geography area'), 'conops.flightGeography.areaKm2', {
      type: 'number',
      width: 185,
      step: '0.01',
      min: 0,
      unit: t('km²')
    }) +
    field(t('Maximum height'), 'conops.flightGeography.maxAltAgl', {
      type: 'number',
      width: 160,
      min: 0,
      unit: t('m AGL')
    }) +
    field(t('Minimum height'), 'conops.flightGeography.minAltAgl', {
      type: 'number',
      width: 150,
      min: 0,
      unit: t('m AGL')
    }) +
    field(t('Vertical contingency buffer'), 'conops.contingency.altBufferM', {
      type: 'number',
      width: 175,
      min: 0,
      unit: 'm'
    }) +
    field(t('Horizontal contingency buffer'), 'conops.contingency.horizBufferM', {
      type: 'number',
      width: 175,
      min: 0,
      unit: 'm'
    }) +
    field(t('Ground risk buffer'), 'conops.groundRiskBufferM', {
      type: 'number',
      width: 175,
      min: 0,
      unit: 'm',
      ref: t('Annex E')
    }) +
    field(t('Operations manual structure'), 'conops.omStructure', { width: 240 }) +
    '</div>' +
    '<div class="wiz-grid">' +
    field(t('Contingency procedure'), 'conops.contingency.procedure', {
      textarea: true,
      rows: 3,
      width: 420,
      hint: t('What the aircraft does in case of loss of control, and how it returns into the volume.')
    }) +
    field(t('Description of the operation'), 'conops.description', { textarea: true, rows: 4, width: 420 }) +
    '</div>' +
    '<div class="wiz-note">' +
    esc(
      t('The population density map grid to use for the retained maximum altitude is') +
        ' « ' +
        grid +
        ' » (' +
        t('Table 4).')
    ) +
    '</div>' +
    field(t('Controlled ground area'), 'conops.controlledGroundArea', {
      check: t('Only involved persons may be under the volume'),
      width: 320
    }) +
    '<h4 class="sub-h">' +
    t('Figures of the file (Annex I)') +
    '</h4>' +
    '<table class="grid"><thead><tr><th>' +
    t('Ref.') +
    '</th><th>' +
    t('Figure') +
    '</th><th>' +
    t('What it shows') +
    '</th><th>' +
    t('Document reference') +
    '</th></tr></thead><tbody>' +
    figures
      .map((f) => {
        return (
          '<tr><td class="mono">' +
          esc(f.id) +
          '</td><td>' +
          esc(f.label) +
          '</td><td class="small">' +
          esc(f.detail) +
          '</td>' +
          '<td><input type="text" aria-label="' +
          t('Document reference') +
          ' ' +
          esc(f.id) +
          '" data-figure="' +
          esc(f.id) +
          '" value="' +
          esc(f.reference) +
          '" placeholder="' +
          t('e.g. Annex 3, fig. 2') +
          '"/></td></tr>'
        );
      })
      .join('') +
    '</tbody></table>';
  return h;
}

function stepGround() {
  const bands = Sora.BANDS.map((b) => {
    return {
      value: b.key,
      label: b.density + (b.key === 'cga' ? ' (' + t('controlled ground area)') : ' ' + t('inhab./km²'))
    };
  });
  return (
    '<p class="lead">' +
    t('Step #2: intrinsic ground risk class. The retained density is the maximum') +
    ' ' +
    t(
      'density within the iGRC footprint — operational volume plus buffer — measured on the map designated by the authority.'
    ) +
    '</p>' +
    '<div class="wiz-grid">' +
    field(t('Maximum population density'), 'ground.band', { options: bands, width: 290, ref: t('Table 3') }) +
    '</div>' +
    '<div class="derivation" id="wizDerivation">' +
    derivationFor('ground') +
    '</div>'
  );
}

function stepMitig() {
  let h =
    '<p class="lead">' +
    t('Step #3 (optional): ground risk mitigations. They are deducted in numerical order') +
    ' ' +
    t('M1(A), M1(B), M1(C), M2; the credit depends on the level of robustness (Table 5).') +
    '</p>';
  Sora.GROUND_MITIGATIONS.forEach((m) => {
    const curRob = value('ground.mitigations.' + m.key) || 'none';
    h +=
      '<div class="mitig">' +
      '<div><b>' +
      esc(m.label) +
      '</b><small>' +
      esc(m.note) +
      '</small></div>' +
      '<select data-path="ground.mitigations.' +
      m.key +
      '" aria-label="' +
      esc(m.label) +
      '">' +
      ['none', 'low', 'medium', 'high']
        .map((r) => {
          let lbl = r === 'none' ? t('Not applied') : t('Robustness') + ' ' + r;
          if (r !== 'none' && !m.credit[r]) lbl += ' (' + t('no credit)');
          return '<option value="' + r + '"' + (curRob === r ? ' selected' : '') + '>' + lbl + '</option>';
        })
        .join('') +
      '</select></div>';
  });
  h += '</div><div class="derivation" id="wizDerivation">' + derivationFor('mitig') + '</div>';
  return h;
}

function stepAir() {
  let h =
    '<p class="lead">' +
    t('Steps #4 and #5: the ARC qualifies the risk of collision with manned aircraft in the') +
    ' ' +
    t('operational volume (12 aggregated categories, Figure 6; AEC classes of Annex C). Strategic mitigations') +
    ' ' +
    t('reduce the residual ARC.') +
    '</p><div class="wiz-grid">' +
    field(t('Initial ARC'), 'air.iarc', {
      options: [
        { value: 'a', label: t('ARC-a — risk acceptable without tactical mitigation') },
        { value: 'b', label: t('ARC-b — encounter unlikely, TMPR Low') },
        { value: 'c', label: t('ARC-c — moderate encounter, TMPR Medium') },
        { value: 'd', label: t('ARC-d — frequent encounter, TMPR High') }
      ],
      width: 330
    }) +
    field(t('Encounter category (AEC)'), 'air.aec', { width: 210, placeholder: 'AEC-3', ref: t('Annex C') }) +
    '</div>' +
    '<h4 class="sub-h">' +
    t('Airspace characterisation') +
    '</h4><div class="wiz-grid">' +
    field(t('Overflown assembly of people'), 'airspace.overPeople', {
      check: t('A gathering of people is under the volume'),
      width: 330
    }) +
    field(t('Controlled airspace'), 'airspace.controlledAirspace', {
      check: t('The volume is in controlled airspace (CTR)'),
      width: 300
    }) +
    field(t('Urban volume'), 'airspace.urban', { check: t('The volume is above an urban area'), width: 290 }) +
    field(t('Urban adjacent area'), 'airspace.adjacentUrban', { check: t('The adjacent area is dense'), width: 280 }) +
    '</div>' +
    '<h4 class="sub-h">' +
    t('Strategic mitigations') +
    '</h4><div class="wiz-note">' +
    field(t('Crew with an airspace observer'), 'air.mitigations.vlosObserver', {
      check: t('Reduces the ARC by one level, without going below ARC-a (Step #5)'),
      width: 400
    }) +
    field(t('Air traffic control agreement'), 'air.mitigations.atcAgreement', {
      check: t('Conditions the operation in ARC-d'),
      width: 400
    }) +
    field(t('Restricted or reserved airspace'), 'air.mitigations.restrictedAirspace', {
      check: t('Reduction according to Annex C'),
      width: 400
    }) +
    '</div>';
  if (value('uas.operationType') === 'BVLOS') {
    h +=
      '<h4 class="sub-h">' +
      t('HAZID — airspace hazards (BVLOS operation)') +
      '</h4>' +
      '<p class="hint">' +
      t('For a BVLOS operation, the airspace hazard identification matrix is') +
      ' ' +
      t('generally expected at the eligibility stage.') +
      '</p>' +
      '<table class="grid"><thead><tr><th>' +
      t('Hazard') +
      '</th><th>' +
      t('Effect') +
      '</th><th>' +
      t('Mitigation') +
      '</th><th>' +
      t('Severity') +
      '</th><th>' +
      t('Status') +
      '</th></tr></thead><tbody>' +
      Sora.hazidMatrix(cur.draft)
        .map((r) => {
          return (
            '<tr><td><b>' +
            esc(r.label) +
            '</b><small class="small">' +
            esc(r.ref) +
            '</small></td>' +
            '<td class="small">' +
            esc(r.effect) +
            '</td>' +
            '<td><input type="text" aria-label="' +
            t('Mitigation') +
            ' ' +
            esc(r.label) +
            '" data-hazid="' +
            esc(r.key) +
            '" data-hazid-field="mitigation" value="' +
            esc(r.mitigation) +
            '" placeholder="' +
            t('Retained mitigation') +
            '"/></td>' +
            '<td><input type="text" aria-label="' +
            t('Severity') +
            ' ' +
            esc(r.label) +
            '" data-hazid="' +
            esc(r.key) +
            '" data-hazid-field="severity" value="' +
            esc(r.severity) +
            '" placeholder="' +
            t('Minor / Major') +
            '"/></td>' +
            '<td><span class="chip ' +
            (r.status === t('Addressed') ? 'AUTHORISED' : 'PENDING') +
            '">' +
            esc(r.status) +
            '</span></td></tr>'
          );
        })
        .join('') +
      '</tbody></table>';
  }
  return h;
}

function stepTmpr() {
  const op = value('uas.operationType');
  return (
    '<p class="lead">' +
    t('Step #6: the tactical mitigation performance requirement follows from the residual ARC') +
    ' ' +
    '(' +
    t('Table 6). It translates into detect and avoid (DAA) means or, in VLOS, into a documented') +
    ' ' +
    t('deconfliction scheme.') +
    '</p>' +
    '<div class="derivation" id="wizDerivation">' +
    derivationFor('tmpr') +
    '</div>' +
    '<div class="wiz-grid">' +
    field(t('Deconfliction scheme or DAA system'), 'air.tactical', {
      textarea: true,
      rows: 4,
      width: 520,
      placeholder:
        op === 'BVLOS'
          ? t('Detection means, avoidance decision criteria, level of robustness reached.')
          : t('Detection methods, avoidance decision criteria, phraseology with the observer.')
    }) +
    '</div>'
  );
}

function stepSail() {
  return (
    '<p class="lead">' +
    t('Step #7: the SAIL — Specific Assurance and Integrity Level — is read in Table 7 at') +
    ' ' +
    t('the intersection of the final GRC and the residual ARC. It drives the robustness expected of each safety') +
    ' ' +
    t('objective and the required containment level.') +
    '</p>' +
    '<div class="derivation big" id="wizDerivation">' +
    derivationFor('sail') +
    '</div>' +
    '<table class="grid sail"><thead><tr><th>' +
    t('GRC \\\\ ARC') +
    '</th><th>ARC-a</th><th>ARC-b</th><th>ARC-c</th><th>ARC-d</th></tr></thead><tbody>' +
    Sora.SAIL_TABLE.map((row) => {
      return (
        '<tr><th>' +
        esc(row.label) +
        '</th>' +
        row.values
          .map((v, i) => {
            const active =
              cur.result.fgrc.value === row.grc &&
              String(cur.result.arc.rarc).toUpperCase() === String.fromCharCode(65 + i);
            return '<td class="' + (active ? 'hit' : '') + '">' + esc(v) + '</td>';
          })
          .join('') +
        '</tr>'
      );
    }).join('') +
    '</tbody></table>'
  );
}

function stepContainment() {
  const r = cur.result.containment;
  const table = Sora.containmentTable(
    num(value('uas.characteristicDimension')),
    num(value('uas.maxSpeed')),
    !!value('ground.adjacent.shelterApplicable')
  );
  let h =
    '<p class="lead">' +
    t('Step #8: containment protects the adjacent area, beyond the ground risk buffer.') +
    ' ' +
    t(
      'The adjacent area extends over the distance covered in 3 minutes at maximum speed (bounded between 5 and 35 km)'
    ) +
    ', ' +
    'soit <b>' +
    esc(String(r.adjacentKm)) +
    ' km</b> ' +
    t('here. An operational limit is chosen there: accepted average density') +
    ' ' +
    t('and accepted size of assemblies within 1 km of the operational volume.') +
    '</p>';
  if (!table) {
    return (
      h +
      '<div class="wiz-note bad">' +
      t('No containment table applies to this combination of dimension / speed / sheltering assumption.') +
      '</div>'
    );
  }
  h +=
    '<div class="wiz-grid">' +
    field(t('Sheltering applicable in the adjacent area'), 'ground.adjacent.shelterApplicable', {
      check: t('Yes — shelter can be reached in the adjacent area'),
      width: 290
    }) +
    field(t('Average density measured in the adjacent area'), 'ground.adjacent.avgDensity', {
      type: 'number',
      width: 220,
      min: 0,
      unit: t('inhab./km²')
    }) +
    '</div>' +
    '<div class="lims"><b>' +
    esc(table.label) +
    '</b><div class="lims-grid">';
  table.columns.forEach((col, i) => {
    const sel = num(value('ground.adjacent.columnIndex'), 0) === i;
    const level = cur.result.sail.sail ? col.values[cur.result.sail.sail] : null;
    const lvl = level
      ? '<span class="lvl ' + level.toLowerCase() + '">' + esc(level) + '</span>'
      : '<span class="lvl out">' + t('out of scope') + '</span>';
    h +=
      '<label class="lim' +
      (sel ? ' sel' : '') +
      '"><input type="radio" name="adjcol" data-col="' +
      i +
      '"' +
      (sel ? ' checked' : '') +
      '>' +
      '<span class="d">' +
      esc(col.density) +
      '</span><span class="a">' +
      t('assemblies') +
      ' ' +
      esc(col.assembly) +
      '</span>' +
      lvl +
      '</label>';
  });
  h +=
    '</div></div>' +
    '<p class="hint">' +
    t('An “out of scope” cell means the operation cannot be conducted in the specific') +
    ' ' +
    t('category with these operational limits: the volume must be moved, the limits tightened or the') +
    ' ' +
    t('SAIL level reviewed (Step #8, guidance a).') +
    '</p>';
  return h;
}

function stepOso() {
  const list = cur.result.oso;
  if (!list.length) {
    return (
      '<p class="lead">' +
      t('Step #9: safety objectives and their level of robustness (Table 14).') +
      '</p>' +
      '<div class="wiz-note bad">' +
      t('The SAIL is not determined: the safety objectives cannot be established.') +
      '</div>'
    );
  }
  let h =
    '<p class="lead">' +
    t('Step #9: the operational safety objectives and their level of robustness, due under the') +
    ' ' +
    t('SAIL (Table 14). NR means “not required”; L, M and H mean low, medium and high robustness.') +
    ' ' +
    t('The operator demonstrates compliance with each objective; at low robustness, a self-declaration in the') +
    ' ' +
    t('file may be sufficient (Step #10, §4.10.4 b).') +
    '</p>' +
    '<table class="grid oso"><thead><tr><th>' +
    t('Objective') +
    '</th><th>' +
    t('Robustness') +
    '</th><th>' +
    t('Dependencies') +
    '</th><th>' +
    t('Evidence') +
    '</th><th>' +
    t('Self-declaration') +
    '</th></tr></thead><tbody>';
  list.forEach((o) => {
    const rec = cur.draft.oso[o.id] || {};
    h +=
      '<tr' +
      (o.required ? '' : ' class="nr"') +
      '>' +
      '<td><b>' +
      esc(o.id) +
      '</b> ' +
      esc(o.title) +
      (o.note ? '<small class="small">' + esc(o.note) + '</small>' : '') +
      '</td>' +
      '<td><span class="lvl ' +
      (o.robustness === 'NR' ? 'nr' : o.robustness.toLowerCase()) +
      '">' +
      esc(o.robustness) +
      '</span></td>' +
      '<td class="mono small">' +
      esc((o.deps || []).join(', ') || '—') +
      '</td>' +
      '<td><input type="text" aria-label="' +
      t('Evidence') +
      ' ' +
      esc(o.id) +
      '" data-oso="' +
      esc(o.id) +
      '" data-oso-field="evidence" value="' +
      esc(rec.evidence || '') +
      '" placeholder="' +
      t('Document reference') +
      '"/></td>' +
      '<td class="center"><input type="checkbox" aria-label="' +
      t('Self-declaration') +
      ' ' +
      esc(o.id) +
      '" data-oso="' +
      esc(o.id) +
      '" data-oso-field="declared"' +
      (rec.declared ? ' checked' : '') +
      '/></td>' +
      '</tr>';
  });
  return h + '</tbody></table>';
}

function stepErp() {
  const erp = cur.erp;
  let h =
    '<p class="lead">' +
    t('The emergency response plan is always required (OSO#08): it deals with what happens') +
    ' ' +
    t('after the event, not during it. It is attached to the file (FOCA GM “Emergency Response Plan”).') +
    '</p>';
  h += '<div class="wiz-grid">';
  Sora.ERP_ITEMS.forEach((i) => {
    h += field(i.label, 'erp.' + i.key, {
      width: 300,
      hint: i.hint,
      placeholder: i.key === 'responseTime' ? t('e.g. 5 minutes') : ''
    });
  });
  h +=
    '</div><div class="derivation"><b>' +
    t('State') +
    '</b><ul>' +
    '<li>' +
    t('Completeness') +
    ' : <b>' +
    (erp.complete ? t('complete') : esc(erp.missing.length) + ' ' + t('item(s) remaining')) +
    '</b></li>' +
    (erp.missing.length ? '<li>' + esc(erp.missing.join(', ')) + '</li>' : '') +
    '</ul></div>';
  return h;
}

function stepPortfolio() {
  const d = dossier();
  const matrix = d.safety_portfolio.compliance_matrix;
  const mdl = d.safety_portfolio.master_data_list;
  const h =
    '<p class="lead">' +
    t('Step #10: the compliance matrix links each derived requirement to its evidence, and the list') +
    ' ' +
    t('of master documents fixes the version of each attachment. This is what the authority checks first.') +
    '</p>' +
    '<h4 class="sub-h">' +
    t('Compliance matrix') +
    '</h4>' +
    '<table class="grid"><thead><tr><th>' +
    t('Ref.') +
    '</th><th>' +
    t('Requirement') +
    '</th><th>' +
    t('Source') +
    '</th><th>' +
    t('Robustness') +
    '</th><th>' +
    t('Evidence') +
    '</th><th>' +
    t('Owner') +
    '</th><th>' +
    t('Status') +
    '</th></tr></thead><tbody>' +
    matrix
      .map((r) => {
        return (
          '<tr><td class="mono">' +
          esc(r.id) +
          '</td>' +
          '<td class="small">' +
          esc(r.claim) +
          '<small class="small">' +
          esc(r.reference) +
          '</small></td>' +
          '<td class="small">' +
          esc(r.source) +
          '</td>' +
          '<td class="small">' +
          esc(r.robustness || '—') +
          '</td>' +
          '<td><input type="text" aria-label="' +
          t('Evidence') +
          ' ' +
          esc(r.id) +
          '" data-evidence="' +
          esc(r.id) +
          '" data-evidence-field="evidence" value="' +
          esc(r.evidence || '') +
          '" placeholder="' +
          t('Reference') +
          '"/></td>' +
          '<td><input type="text" aria-label="' +
          t('Owner') +
          ' ' +
          esc(r.id) +
          '" data-evidence="' +
          esc(r.id) +
          '" data-evidence-field="owner" value="' +
          esc(r.owner || '') +
          '" placeholder="' +
          t('Who') +
          '"/></td>' +
          '<td><span class="chip ' +
          (r.status === t('Provided') ? 'AUTHORISED' : r.status === t('Self-declared') ? 'PENDING' : 'REFUSED') +
          '">' +
          esc(r.status) +
          '</span></td></tr>'
        );
      })
      .join('') +
    '</tbody></table>' +
    '<h4 class="sub-h">' +
    t('List of master documents') +
    '</h4>' +
    '<table class="grid"><thead><tr><th>' +
    t('Ref.') +
    '</th><th>' +
    t('Document') +
    '</th><th>' +
    t('Version') +
    '</th><th>' +
    t('Status') +
    '</th><th>' +
    t('Owner') +
    '</th></tr></thead><tbody>' +
    mdl
      .map((r) => {
        return (
          '<tr><td class="mono">' +
          esc(r.id) +
          '</td>' +
          '<td class="small">' +
          esc(r.document) +
          '</td>' +
          '<td><input type="text" aria-label="' +
          t('Version') +
          ' ' +
          esc(r.id) +
          '" data-mdl="' +
          esc(r.id) +
          '" data-mdl-field="version" value="' +
          esc(r.version || '') +
          '" placeholder="v1.0"/></td>' +
          '<td><input type="text" aria-label="' +
          t('Status') +
          ' ' +
          esc(r.id) +
          '" data-mdl="' +
          esc(r.id) +
          '" data-mdl-field="status" value="' +
          esc(r.status || '') +
          '" placeholder="' +
          t('Attached') +
          '"/></td>' +
          '<td><input type="text" aria-label="' +
          t('Owner') +
          ' ' +
          esc(r.id) +
          '" data-mdl="' +
          esc(r.id) +
          '" data-mdl-field="owner" value="' +
          esc(r.owner || '') +
          '"/></td></tr>'
        );
      })
      .join('') +
    '</tbody></table>';
  return h;
}

function stepDossier() {
  const d = dossier();
  const r = cur.result;
  const errors = cur.issues.filter((i) => {
    return i.level === 'error';
  });
  const warns = cur.issues.filter((i) => {
    return i.level === 'warning';
  });
  let h =
    '<p class="lead">' +
    t('Step #10: the generated file covers eligibility, the full file, the safety') +
    ' ' +
    t('claims, the emergency response plan, the HAZID, the compliance matrix and the document list.') +
    '</p>';
  if (errors.length) {
    h +=
      '<div class="wiz-note bad"><b>' +
      errors.length +
      ' ' +
      t('blocking point(s)') +
      '</b><ul>' +
      errors
        .map((i) => {
          return '<li><b>' + esc(i.label) + '</b> — ' + esc(i.detail) + '</li>';
        })
        .join('') +
      '</ul></div>';
  } else {
    h +=
      '<div class="wiz-note ok"><b>' +
      t('No blocking point') +
      '</b> — ' +
      t('on the data entered, the operation falls within the scope of SORA 2.5.') +
      '</div>';
  }
  if (warns.length) {
    h +=
      '<div class="wiz-note"><b>' +
      t('Points of attention') +
      '</b><ul>' +
      warns
        .map((i) => {
          return '<li>' + esc(i.detail) + '</li>';
        })
        .join('') +
      '</ul></div>';
  }
  h +=
    '<div class="wiz-summary">' +
    srow(t('iGRC — Table 2'), r.igrc.value === null ? t('out of scope') : r.igrc.value) +
    srow(t('Final GRC — Table 5'), r.fgrc.value === null ? t('out of scope') : r.fgrc.value) +
    srow(
      t('ARC → residual'),
      'ARC-' + String(r.arc.iarc).toUpperCase() + ' → ARC-' + String(r.arc.rarc).toUpperCase()
    ) +
    srow(t('TMPR — Table 6'), r.tmpr.level) +
    srow(t('SAIL — Table 7'), r.sail.sail || '—') +
    srow(t('Containment — Tables 8-13'), r.containment.level || t('out of scope')) +
    srow(
      t('Objectives to demonstrate'),
      r.oso.filter((o) => {
        return o.required;
      }).length
    ) +
    srow(t('Adjacent area'), r.containment.adjacentKm + ' km') +
    '</div>' +
    '<h4 class="sub-h">' +
    t('Document preview') +
    '</h4>' +
    '<div class="preview" tabindex="0" role="region" aria-label="' +
    t('Document preview') +
    '">' +
    esc(SoraDossier.markdown(d)) +
    '</div>' +
    '<div class="wiz-actions">' +
    '<button class="btn primary" id="btnSoraJson">' +
    t('File (JSON)') +
    '</button>' +
    '<button class="btn" id="btnSoraMd">' +
    t('File (Markdown)') +
    '</button>' +
    '<button class="btn" id="btnSoraCsv">' +
    t('Matrix (CSV)') +
    '</button>' +
    '<button class="btn" id="btnSoraPrint">' +
    t('Print') +
    '</button>' +
    '</div>' +
    '<p class="hint">' +
    t('The file accompanies the application: it does not replace the authorisation issued by the competent') +
    ' ' +
    t('authority, and it is not transmitted in its place.') +
    '</p>';
  return h;
}

function srow(label, value) {
  return '<div class="srow"><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>';
}

/* ── Panels ─────────────────────────────────────────────────────── */

function resultsPanel() {
  const r = cur.result;
  const p = SoraDraft.progress(cur.draft);
  const errors = cur.issues.filter((i) => {
    return i.level === 'error';
  });
  const warns = cur.issues.filter((i) => {
    return i.level === 'warning';
  });
  let h =
    '<div class="card"><div class="card-head"><div><h3>' +
    t('Calculation result') +
    '</h3>' +
    '<p>' +
    t('Each value carries the table it is taken from.') +
    '</p></div></div><div class="card-body">' +
    srow(t('iGRC — Table 2'), r.igrc.value === null ? t('out of scope') : r.igrc.value) +
    srow(t('Final GRC — Table 5'), r.fgrc.value === null ? t('out of scope') : r.fgrc.value) +
    srow(
      t('ARC → residual'),
      'ARC-' + String(r.arc.iarc).toUpperCase() + ' → ARC-' + String(r.arc.rarc).toUpperCase()
    ) +
    srow(t('TMPR — Table 6'), r.tmpr.level) +
    srow(t('SAIL — Table 7'), r.sail.sail || '—') +
    srow(t('Containment — Tables 8-13'), r.containment.level || t('out of scope')) +
    srow(t('Adjacent area — Step #8'), r.containment.adjacentKm + ' km') +
    srow(t('File completeness'), p.ratio + ' % (' + p.filled + '/' + p.total + ')') +
    '</div></div>';
  if (errors.length || warns.length) {
    h +=
      '<div class="card"><div class="card-head"><div><h3>' +
      t('What is missing') +
      '</h3>' +
      '<p>' +
      t('What the authority would refuse as it stands.') +
      '</p></div></div><div class="card-body">';
    errors.forEach((i) => {
      h += '<div class="issue err"><b>' + esc(i.label) + '</b><span>' + esc(i.detail) + '</span></div>';
    });
    warns.forEach((i) => {
      h += '<div class="issue warn"><b>' + esc(i.label) + '</b><span>' + esc(i.detail) + '</span></div>';
    });
    h += '</div></div>';
  }
  return h;
}

/* ── Render ─────────────────────────────────────────────────────── */

function render() {
  const host = $('#view-sora');
  if (!host) return;
  if (!cur.draft) load();
  const step = SoraDraft.STEPS[Math.min(cur.step, SoraDraft.STEPS.length - 1)];
  let body;
  if (step.key === 'operator') body = stepOperator();
  else if (step.key === 'uas') body = stepUas();
  else if (step.key === 'conops') body = stepConops();
  else if (step.key === 'ground') body = stepGround();
  else if (step.key === 'mitig') body = stepMitig();
  else if (step.key === 'air') body = stepAir();
  else if (step.key === 'tmpr') body = stepTmpr();
  else if (step.key === 'sail') body = stepSail();
  else if (step.key === 'containment') body = stepContainment();
  else if (step.key === 'oso') body = stepOso();
  else if (step.key === 'erp') body = stepErp();
  else if (step.key === 'portfolio') body = stepPortfolio();
  else body = stepDossier();

  const progress = SoraDraft.progress(cur.draft);
  const nav =
    '<ol class="wiz-steps">' +
    SoraDraft.STEPS.map((s, i) => {
      const st = progress.steps[i];
      return (
        '<li class="' +
        (i === cur.step ? 'on ' : '') +
        (st.complete ? 'done' : '') +
        '">' +
        '<button data-step="' +
        i +
        '"><span class="n">' +
        (i + 1) +
        '</span>' +
        esc(s.label) +
        '<small>' +
        esc(s.ref) +
        '</small></button></li>'
      );
    }).join('') +
    '</ol>' +
    /* On a phone the list would push the form off the screen. */
    '<select class="wiz-pick" id="wizPick" aria-label="' +
    t('Step') +
    '">' +
    SoraDraft.STEPS.map((s, i) => {
      return (
        '<option value="' +
        i +
        '"' +
        (i === cur.step ? ' selected' : '') +
        '>' +
        (i + 1) +
        '. ' +
        esc(s.label) +
        (progress.steps[i].complete ? ' ✓' : '') +
        '</option>'
      );
    }).join('') +
    '</select>';

  host.innerHTML =
    '<div class="wiz-head">' +
    '<div class="wiz-title"><b>' +
    t('SORA 2.5') +
    '</b>' +
    (cur.draft.slot ? '<span class="mono">' + esc(cur.draft.slot.reference) + '</span>' : '') +
    '<span class="chip SORA">' +
    esc(cur.draft.operator.name || t('Operator not filled in')) +
    '</span></div>' +
    '<div class="meter"><div class="bar"><i style="width:' +
    progress.ratio +
    '%"></i></div>' +
    '<span>' +
    progress.ratio +
    ' % — ' +
    progress.filled +
    '/' +
    progress.total +
    ' rubriques, ' +
    progress.openSteps +
    ' ' +
    t('incomplete step(s)') +
    '</span></div>' +
    '</div>' +
    '<div class="wiz">' +
    '<aside class="wiz-nav">' +
    nav +
    '</aside>' +
    '<div class="wiz-main">' +
    '<div class="card"><div class="card-head"><div><h2>' +
    esc(step.label) +
    '</h2><p>' +
    esc(step.ref) +
    '</p></div>' +
    '<div class="spacer"></div><span class="chip SORA">' +
    t('Step') +
    ' ' +
    (cur.step + 1) +
    '/' +
    SoraDraft.STEPS.length +
    '</span></div>' +
    '<div class="card-body">' +
    requirements(step.key) +
    body +
    '</div>' +
    '<div class="wiz-foot">' +
    '<button class="btn ghost" id="wizPrev"' +
    (cur.step === 0 ? ' disabled' : '') +
    '>' +
    t('Previous') +
    '</button>' +
    '<button class="btn ghost" id="wizSave">' +
    t('Save') +
    '</button>' +
    '<span class="spacer" style="flex:1"></span>' +
    (cur.step < SoraDraft.STEPS.length - 1
      ? '<button class="btn primary" id="wizNext">' + t('Next step') + '</button>'
      : '<button class="btn primary" id="wizFinish">' + t('File generated') + '</button>') +
    '</div></div></div>' +
    '<aside class="wiz-side">' +
    resultsPanel() +
    '</aside>' +
    '</div>';

  bind();
}

function goTo(step) {
  cur.step = step;
  persist();
  render();
  $('#views').scrollTop = 0;
}

/* ── Bind ──────────────────────────────────────────────────────── */

function bind() {
  $$('#view-sora [data-path]').forEach((n) => {
    n.onchange = function () {
      const path = this.dataset.path;
      if (this.type === 'checkbox') SoraDraft.set(cur.draft, path, this.checked);
      else if (this.type === 'number') SoraDraft.set(cur.draft, path, num(this.value));
      else SoraDraft.set(cur.draft, path, this.value);
      changed(path);
    };
  });
  $$('#view-sora [data-col]').forEach((n) => {
    n.onchange = function () {
      SoraDraft.set(cur.draft, 'ground.adjacent.columnIndex', num(this.dataset.col, 0));
      changed('ground.adjacent.columnIndex');
    };
  });
  $$('#view-sora [data-oso]').forEach((n) => {
    n.onchange = function () {
      const id = this.dataset.oso;
      const f = this.dataset.osoField;
      cur.draft.oso[id] = cur.draft.oso[id] || {};
      cur.draft.oso[id][f] = this.type === 'checkbox' ? this.checked : this.value;
      changed('oso.' + id);
    };
  });
  $$('#view-sora [data-evidence]').forEach((n) => {
    n.onchange = function () {
      const id = this.dataset.evidence;
      const f = this.dataset.evidenceField;
      cur.draft.evidence[id] = cur.draft.evidence[id] || {};
      cur.draft.evidence[id][f] = this.value;
      changed('evidence.' + id);
    };
  });
  $$('#view-sora [data-mdl]').forEach((n) => {
    n.onchange = function () {
      const id = this.dataset.mdl;
      const f = this.dataset.mdlField;
      cur.draft.mdl[id] = cur.draft.mdl[id] || {};
      cur.draft.mdl[id][f] = this.value;
      changed('mdl.' + id);
    };
  });
  $$('#view-sora [data-figure]').forEach((n) => {
    n.onchange = function () {
      const id = this.dataset.figure;
      cur.draft.figures[id] = cur.draft.figures[id] || {};
      cur.draft.figures[id].reference = this.value;
      changed('figures.' + id);
    };
  });
  $$('#view-sora [data-hazid]').forEach((n) => {
    n.onchange = function () {
      const id = this.dataset.hazid;
      const f = this.dataset.hazidField;
      cur.draft.hazid[id] = cur.draft.hazid[id] || {};
      cur.draft.hazid[id][f] = this.value;
      changed('hazid.' + id);
    };
  });
  $$('#view-sora [data-step]').forEach((n) => {
    n.onclick = function () {
      goTo(num(n.dataset.step, 0));
    };
  });
  $('#wizPick').onchange = function () {
    goTo(num(this.value, 0));
  };
  labelCells($('#view-sora'));
  const prev = $('#wizPrev');
  if (prev)
    prev.onclick = function () {
      if (cur.step > 0) goTo(cur.step - 1);
    };
  const next = $('#wizNext');
  if (next)
    next.onclick = function () {
      if (cur.step < SoraDraft.STEPS.length - 1) goTo(cur.step + 1);
    };
  const finish = $('#wizFinish');
  if (finish)
    finish.onclick = function () {
      persist();
      OperationsUI.toast(t('File generated'));
    };
  const save = $('#wizSave');
  if (save)
    save.onclick = function () {
      persist();
      OperationsUI.toast(t('Draft saved'));
    };
  const json = $('#btnSoraJson');
  if (json)
    json.onclick = function () {
      download('dossier_sora_' + ref() + '.json', JSON.stringify(dossier(), null, 2), 'application/json');
    };
  const md = $('#btnSoraMd');
  if (md)
    md.onclick = function () {
      download('dossier_sora_' + ref() + '.md', SoraDossier.markdown(dossier()), 'text/markdown');
    };
  const csv = $('#btnSoraCsv');
  if (csv)
    csv.onclick = function () {
      download('matrice_conformite_' + ref() + '.csv', SoraDossier.csv(dossier()), 'text/csv');
    };
  const print = $('#btnSoraPrint');
  if (print) print.onclick = printDossier;
}

function ref() {
  return (cur.draft.slot && cur.draft.slot.reference) || 'projet';
}

function download(name, content, type) {
  const op = OperationsUI.currentState();
  if (op && op.demo) {
    const mark = t('DEMONSTRATION — FICTITIOUS OPERATOR AND DATA');
    name = 'DEMO_' + name;
    if (type === 'text/markdown') content = '> **' + mark + '**\n\n' + content;
    else if (type === 'text/csv') content = mark + '\n' + content;
    else if (type === 'application/json')
      content = JSON.stringify(Object.assign({ avertissement: mark }, JSON.parse(content)), null, 2);
    else if (type === 'text/html')
      content = content.replace(/<body[^>]*>/, (b) => {
        return b + '<p style="border:2px solid #c0392b;color:#c0392b;padding:8px;font-weight:700">' + mark + '</p>';
      });
  }
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
  }, 1000);
}

function printDossier() {
  const w = window.open('', '_blank');
  if (!w) {
    OperationsUI.toast(t('Printing blocked by the browser'));
    return;
  }
  /* The document is replaced, not appended, and the print waits for
     the layout: printing before the write is laid out gives a blank
     page in some browsers. */
  try {
    w.document.open();
    const op = OperationsUI.currentState();
    const mark =
      op && op.demo
        ? '<p style="border:2px solid #c0392b;color:#c0392b;padding:8px;font-weight:700">' +
          t('DEMONSTRATION — FICTITIOUS OPERATOR AND DATA') +
          '</p>'
        : '';
    w.document.write(
      SoraDossier.html(dossier()).replace(/<body[^>]*>/, (b) => {
        return b + mark;
      })
    );
    w.document.close();
    w.focus();
  } catch (e) {
    OperationsUI.toast(t('Printable document unavailable'));
    return;
  }
  setTimeout(() => {
    try {
      w.print();
    } catch (e) {
      /* the operator prints from the browser */
    }
  }, 400);
}

/* ── Prefill ───────────────────────────────────────────────────── */

function prefillOperator() {
  const org = state.operator || {};
  const op = cur.draft.operator;
  const ins = org.insurance || {};
  if (!op.name) op.name = org.name || '';
  if (!op.operatorNumber) op.operatorNumber = org.operatorNumber || '';
  if (!op.uid) op.uid = org.uid || '';
  if (!op.billingAddress) op.billingAddress = org.address || '';
  if (!op.insurance.insurer) op.insurance.insurer = ins.insurer || '';
  if (!op.insurance.policy) op.insurance.policy = ins.policy || '';
  if (ins.sumCHF && (!op.insurance.sumCHF || op.insurance.sumCHF === 1000000)) op.insurance.sumCHF = ins.sumCHF;
  if (!op.insurance.validUntil) op.insurance.validUntil = ins.validUntil || '';
  if (!op.contact.email) op.contact.email = org.email || '';
  if (!op.contact.phone) op.contact.phone = org.phone || '';
}

function open(slot) {
  load();
  prefillOperator();
  if (slot) {
    const drone = OperationsData.drone(state, slot.droneId);
    const pilot = OperationsData.member(state, slot.pilotId);
    if (drone) {
      if (!cur.draft.uas.designer) cur.draft.uas.designer = drone.maker || '';
      if (!cur.draft.uas.model) cur.draft.uas.model = drone.model || '';
      cur.draft.uas.mtomKg = drone.mtomKg || cur.draft.uas.mtomKg;
    }
    const m = slot.mission || {};
    if (m.maxAltitude) cur.draft.conops.flightGeography.maxAltAgl = m.maxAltitude;
    if (m.groundRiskBuffer) cur.draft.conops.groundRiskBufferM = m.groundRiskBuffer;
    if (m.contingencyBuffer) cur.draft.conops.contingency.horizBufferM = m.contingencyBuffer;
    if (m.coordinates && m.coordinates.length > 2) {
      cur.draft.conops.flightGeography.areaKm2 = Math.round(OperationsRules.areaM2(m.coordinates) / 10000) / 100;
    }
    cur.draft.slot = {
      id: slot.id,
      reference: slot.reference,
      start: slot.start,
      end: slot.end,
      pilot: pilot ? pilot.name : ''
    };
  }
  recompute();
  persist();
  render();
  if (OperationsUI.switchView) OperationsUI.switchView('sora');
}

function reset() {
  cur.draft = SoraDraft.defaults();
  inheritOperator(cur.draft.operator, state.operator || {});
  cur.step = 0;
  recompute();
  persist();
  render();
}

export const STEPS = SoraDraft.STEPS;

export { open, render, reset };
