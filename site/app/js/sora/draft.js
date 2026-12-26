/* SoraDraft — the draft model of the SORA 2.5 wizard.

   The wizard edits a draft, not a dossier: a draft is the operator's
   working copy of the file, with everything not yet known left empty
   and flagged. This module owns three things and nothing else:

     the schema      what a draft holds, with a default for each field
     the migration   how a draft written by an earlier version is read
     the completion  what is still missing, step by step

   Pure module: no DOM, no network. The interface asks it what is
   missing, the user interface shows it, and the tests check it. */

import { t } from '../shared/i18n.js';

const VERSION = 2;

/* The steps of the wizard, in the order of the method. Each step
   declares what it requires; the wizard turns a requirement into a
   line on screen and the progress bar. */
const STEPS = [
  {
    key: 'operator',
    label: t('Operator'),
    ref: t('FOCA-UAS-GM-SORA2.5 §3'),
    requires: [
      { path: 'operator.name', label: t('Operator name') },
      { path: 'operator.operatorNumber', label: t('UAS operator number (dLIS)') },
      { path: 'operator.insurance.insurer', label: t('Insurer') },
      { path: 'operator.insurance.policy', label: t('Insurance policy') },
      { path: 'operator.insurance.sumCHF', label: t('Sum insured'), min: 1000000 },
      { path: 'operator.insurance.validUntil', label: t('Insurance valid until'), dateNotPast: true },
      { path: 'operator.contact.email', label: t('Point of contact — e-mail') },
      { path: 'operator.contact.phone', label: t('Point of contact — phone') }
    ]
  },
  {
    key: 'uas',
    label: 'UAS',
    ref: '§4',
    requires: [
      { path: 'uas.designer', label: t('Design organisation') },
      { path: 'uas.model', label: t('Model') },
      { path: 'uas.characteristicDimension', label: t('Characteristic dimension'), min: 0.01 },
      { path: 'uas.maxSpeed', label: t('Maximum speed'), min: 0.1 },
      { path: 'uas.mtomKg', label: 'MTOM', min: 0.001 },
      { path: 'uas.operationType', label: t('Mode of operation') },
      { path: 'uas.dvrOrTc', label: t('DVR or type certificate') }
    ]
  },
  {
    key: 'conops',
    label: t('ConOps and volumes'),
    ref: t('Step #1'),
    requires: [
      { path: 'conops.authType', label: t('Type of authorisation requested') },
      { path: 'conops.description', label: t('Description of the operation'), minLength: 40 },
      { path: 'conops.flightGeography.areaKm2', label: t('Flight geography area'), min: 0.001 },
      { path: 'conops.flightGeography.maxAltAgl', label: t('Maximum height'), min: 1 },
      { path: 'conops.contingency.altBufferM', label: t('Vertical contingency buffer'), min: 1 },
      { path: 'conops.contingency.horizBufferM', label: t('Horizontal contingency buffer'), min: 1 },
      { path: 'conops.contingency.procedure', label: t('Contingency procedure'), minLength: 20 },
      { path: 'conops.groundRiskBufferM', label: t('Ground risk buffer'), min: 1 },
      { path: 'conops.omStructure', label: t('Operations manual structure') }
    ]
  },
  {
    key: 'ground',
    label: t('Ground risk — iGRC'),
    ref: t('Step #2'),
    requires: [{ path: 'ground.band', label: t('Maximum population density') }]
  },
  {
    key: 'mitig',
    label: t('Ground mitigations — GRC'),
    ref: t('Step #3'),
    requires: []
  },
  {
    key: 'air',
    label: t('Air risk — ARC'),
    ref: t('Steps #4 and #5'),
    requires: [
      { path: 'air.iarc', label: t('Initial ARC') },
      { path: 'air.aec', label: t('Encounter category (AEC)'), minLength: 2 }
    ]
  },
  {
    key: 'tmpr',
    label: 'TMPR',
    ref: t('Step #6'),
    requires: [
      {
        path: 'air.tactical',
        label: t('Deconfliction scheme or DAA system'),
        minLength: 20,
        whenPath: 'uas.operationType',
        whenValue: 'BVLOS'
      }
    ]
  },
  {
    key: 'sail',
    label: 'SAIL',
    ref: t('Step #7'),
    requires: []
  },
  {
    key: 'containment',
    label: t('Containment'),
    ref: t('Step #8'),
    requires: [{ path: 'ground.adjacent.avgDensity', label: t('Average density of the adjacent area'), min: 1 }]
  },
  {
    key: 'oso',
    label: t('Safety objectives'),
    ref: t('Step #9'),
    requires: []
  },
  {
    key: 'erp',
    label: t('Emergency response plan'),
    ref: 'OSO#08',
    requires: []
  },
  {
    key: 'portfolio',
    label: t('Compliance and documents'),
    ref: t('Step #10'),
    requires: []
  },
  {
    key: 'dossier',
    label: t('File'),
    ref: t('Step #10'),
    requires: []
  }
];

/* ── Path access ─────────────────────────────────────────────────── */

function get(obj, path) {
  const parts = path.split('.');
  let node = obj;
  for (let i = 0; i < parts.length; i++) {
    if (node === null || node === undefined) return undefined;
    node = node[parts[i]];
  }
  return node;
}

function set(obj, path, value) {
  const parts = path.split('.');
  let node = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!node[parts[i]] || typeof node[parts[i]] !== 'object') node[parts[i]] = {};
    node = node[parts[i]];
  }
  node[parts[parts.length - 1]] = value;
  return obj;
}

/* ── Schema and migration ────────────────────────────────────────── */

function defaults() {
  return {
    version: VERSION,
    operator: {
      name: '',
      operatorNumber: '',
      uid: '',
      insurance: { insurer: '', policy: '', sumCHF: 1000000, validUntil: '' },
      contact: { name: '', email: '', phone: '' },
      billingAddress: '',
      consultant: ''
    },
    uas: {
      designer: '',
      model: '',
      characteristicDimension: 0,
      maxSpeed: 0,
      mtomKg: 0,
      dvrOrTc: '',
      dg: 'none',
      operationType: 'VLOS'
    },
    conops: {
      authType: '',
      description: '',
      omStructure: '',
      flightGeography: { areaKm2: 0, maxAltAgl: 120, minAltAgl: 0, shape: '' },
      contingency: { altBufferM: 30, horizBufferM: 60, procedure: '' },
      groundRiskBufferM: 60,
      controlledGroundArea: false
    },
    airspace: { overPeople: false, controlledAirspace: false, urban: false, adjacentUrban: false },
    ground: {
      band: 'lt50',
      mitigations: { M1A: 'none', M1B: 'none', M1C: 'none', M2: 'none' },
      adjacent: { avgDensity: 0, assemblies: '<40k', columnIndex: 0, shelterApplicable: false }
    },
    air: {
      iarc: 'c',
      aec: '',
      tactical: '',
      hazid: false,
      mitigations: { vlosObserver: false, atcAgreement: false, restrictedAirspace: false }
    },
    figures: {},
    erp: {},
    hazid: {},
    mdl: {},
    oso: {},
    evidence: {},
    slot: null
  };
}

/* Dangerous goods used to be stored as the French text of the option. */
const LEGACY_DANGEROUS_GOODS = { 'Non applicable': 'none', 'Applicable — transport de batteries lithium': 'batteries' };
const LEGACY_AUTH_TYPES = { unique: 'single', récurrente: 'recurring', permanente: 'permanent' };

/* Fill the gaps of an older draft without touching what it holds. */
function migrate(draft) {
  const base = defaults();
  if (!draft || typeof draft !== 'object') return base;
  const out = merge(base, draft);
  out.version = VERSION;
  /* The authorisation types used to be stored as French words. */
  out.conops.authType = LEGACY_AUTH_TYPES[out.conops.authType] || out.conops.authType;
  ['figures', 'erp', 'hazid', 'mdl', 'oso', 'evidence'].forEach((k) => {
    if (!out[k] || typeof out[k] !== 'object') out[k] = {};
  });
  out.uas.dg = LEGACY_DANGEROUS_GOODS[out.uas.dg] || out.uas.dg;
  return out;
}

function merge(base, over) {
  Object.keys(over || {}).forEach((k) => {
    const v = over[k];
    if (
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      base[k] &&
      typeof base[k] === 'object' &&
      !Array.isArray(base[k])
    ) {
      merge(base[k], v);
    } else if (v !== undefined) {
      base[k] = v;
    }
  });
  return base;
}

/* ── Requirements ────────────────────────────────────────────────── */

function requirementMet(draft, req) {
  const v = get(draft, req.path);
  if (req.whenPath && get(draft, req.whenPath) !== req.whenValue) return true;
  if (req.min !== undefined) {
    const n = Number(v);
    if (!isFinite(n) || n < req.min) return false;
    return true;
  }
  if (req.minLength !== undefined) {
    if (!v || String(v).trim().length < req.minLength) return false;
    return true;
  }
  if (req.dateNotPast) {
    if (!v) return false;
    const time = new Date(v).getTime();
    return isFinite(time) && time >= Date.now();
  }
  if (req.oneOf) {
    return req.oneOf.indexOf(v) !== -1;
  }
  if (typeof v === 'boolean') return true;
  return v !== undefined && v !== null && String(v).trim() !== '';
}

function stepByKey(key) {
  for (let i = 0; i < STEPS.length; i++) if (STEPS[i].key === key) return STEPS[i];
  return null;
}

/* What the step still asks for. */
function stepStatus(draft, key) {
  const step = stepByKey(key);
  if (!step) return { key, label: key, total: 0, filled: 0, missing: [], complete: true };
  const missing = [];
  step.requires.forEach((req) => {
    if (!requirementMet(draft, req)) missing.push({ path: req.path, label: req.label });
  });
  return {
    key: step.key,
    label: step.label,
    ref: step.ref,
    total: step.requires.length,
    filled: step.requires.length - missing.length,
    missing,
    complete: missing.length === 0
  };
}

/* Every step, with what it still asks for. */
function steps(draft) {
  return STEPS.map((s) => {
    return stepStatus(draft, s.key);
  });
}

/* The completion of the whole file, as a ratio and a count. */
function progress(draft) {
  const list = steps(draft);
  let total = 0,
    filled = 0,
    open = 0;
  list.forEach((s) => {
    total += s.total;
    filled += s.filled;
    if (!s.complete) open++;
  });
  return {
    ratio: total ? Math.round((filled / total) * 100) : 100,
    filled,
    total,
    openSteps: open,
    steps: list
  };
}

/* ── Cross-step issues ───────────────────────────────────────────── */

/* The issues the engine sees, plus the ones the engine cannot see:
   an incomplete emergency response plan, objectives without evidence,
   a matrix line without a reference. */
function issues(draft, result, screen, erp) {
  const out = [];
  (result.blockers || []).forEach((b) => {
    out.push({ level: 'error', step: b.code === 'HAZID' ? 'air' : 'operator', label: b.label, detail: b.detail });
  });
  (result.warnings || []).forEach((w) => {
    out.push({ level: 'warning', step: 'mitig', label: t('Point of attention'), detail: w });
  });
  if (screen && !screen.soraRequired) {
    out.push({
      level: 'warning',
      step: 'operator',
      label: t('A simpler procedure may be applicable'),
      detail: screen.detail
    });
  }
  if (erp && !erp.complete) {
    out.push({
      level: 'error',
      step: 'erp',
      label: t('Emergency response plan incomplete'),
      detail: t('Still to be filled in') + ' : ' + erp.missing.join(', ') + '.'
    });
  }
  (result.oso || []).forEach((o) => {
    if (!o.required) return;
    const rec = (draft.oso || {})[o.id] || {};
    if (!rec.evidence && !rec.declared) {
      out.push({
        level: 'error',
        step: 'oso',
        label: o.id + ' — ' + t('without evidence or self-declaration'),
        detail:
          t('The required robustness is') +
          ' « ' +
          o.robustness +
          ' ». ' +
          t('At low robustness, a self-declaration in the file may be sufficient (Step #10, §4.10.4 b).')
      });
    }
  });
  return out;
}

/* ── Public interface ───────────────────────────────────────────── */

export {
  VERSION,
  STEPS,
  get,
  set,
  defaults,
  migrate,
  merge,
  requirementMet,
  stepStatus,
  stepByKey,
  steps,
  progress,
  issues
};
