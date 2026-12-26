/* OperationsRules — regulatory engine of the Luavi Operations module.

   A slot in the operations calendar is not a calendar entry: it is an authorisation
   envelope. This module turns a planned mission (geometry, ceiling, buffers)
   plus the operator context (aircraft, remote pilot, hub, time window)
   into the list of permissions the flight needs, the authority that grants
   each of them, the statutory notice period, the filing deadline and the
   dossier that must be filed.

   Everything here is pure: no DOM, no network. The airspace facts come from
   the FOCA layer of swisstopo (ch.bazl.einschraenkungen-drohnen), which
   carries, per zone, the competent authority, its contact details and the
   official notice period (auth_intervalbefore, ISO-8601 duration).

   The engine states what it knows and what it does not: the final
   classification of an operation and the granting of any permit are the
   competence of the competent authority (OFAC, Skyguide, the aerodrome
   operator, the canton). The engine prepares the file and the calendar.

   References are given as SR (Recueil officiel fédéral) numbers so they can
   be checked by the authority reading the dossier. */

import { t, lang } from '../shared/i18n.js';

/* ─── Legal references ────────────────────────────────────────────── */

const REF = {
  VLK: t('SR 748.941 — DETEC Ordinance on special categories of aircraft (VLK)'),
  VLK_22: t('SR 748.941 art. 22 — law applicable to unmanned aircraft'),
  VLK_23: t(
    'SR 748.941 art. 23 — aerodromes: the exemption is granted by air traffic control, in agreement with the aerodrome operator; for other aerodromes, by the operator'
  ),
  VLK_24: t('SR 748.941 art. 24 — restrictions linked to military zones and airspace security'),
  VLK_26: t(
    'SR 748.941 art. 26 — minimum age of the remote pilot (12 in the Open category, 14 in the Specific category)'
  ),
  VLK_29: t(
    'SR 748.941 art. 29a-29c — U-space volumes: designation by FOCA, certification of U-space service providers, data exchange and interoperability'
  ),
  VLK_FIELDS: t('SR 748.132.3 — off-aerodrome landings: not applicable to drones; the landowner’s consent is required'),
  EU_947: t('Implementing Regulation (EU) 2019/947 — operation of unmanned aircraft'),
  EU_945: t('Delegated Regulation (EU) 2019/945 — technical requirements and class marking'),
  EU_1139: t('Regulation (EU) 2018/1139 — regulatory framework'),
  EU_664: t('Implementing Regulation (EU) 2021/664 — U-space'),
  ATA: t('SR 0.748.127.192.68 — Air Transport Agreement: EU regulations apply in Switzerland as in a member state'),
  INSURANCE: t(
    "FOCA GM CBO §9 — third-party liability, guaranteed sum of at least CHF 1'000'000 for any drone above 250 g, valid in Switzerland"
  ),
  SORA: t('FOCA-UAS-GM-SORA (ISS 03/REV 01, in force on 14.12.2026) — SORA 2.5 method'),
  SORA_P1: t('FOCA-UAS-APP-SORA2.5-PART1 — application for operational authorisation (eligibility)'),
  SORA_P2: t('FOCA-UAS-APP-SORA2.5-PART2 — safety portfolio'),
  REG: t('Registration of the UAS operator on the FOCA dLIS platform; the operator receives a UAS operator number'),
  DLIS: 'https://www.dlis.bazl.admin.ch'
};

/* Status vocabulary used across the module. */
const OK = 'OK',
  WARN = 'WARN',
  BLOCK = 'BLOCK';

/* ─── Geometry (pure, local metric frame) ─────────────────────────── */

const DEG = Math.PI / 180;
const R_EARTH = 6371000;

function frame(coords) {
  const lon0 = coords[0][0],
    lat0 = coords[0][1];
  const kx = R_EARTH * Math.cos(lat0 * DEG) * DEG;
  const ky = R_EARTH * DEG;
  return {
    x(lon) {
      return (lon - lon0) * kx;
    },
    y(lat) {
      return (lat - lat0) * ky;
    }
  };
}

function bbox(coords) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  coords.forEach((c) => {
    if (c[0] < b[0]) b[0] = c[0];
    if (c[1] < b[1]) b[1] = c[1];
    if (c[0] > b[2]) b[2] = c[0];
    if (c[1] > b[3]) b[3] = c[1];
  });
  return b;
}

function lengthM(coords) {
  const f = frame(coords);
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const dx = f.x(coords[i][0]) - f.x(coords[i - 1][0]);
    const dy = f.y(coords[i][1]) - f.y(coords[i - 1][1]);
    total += Math.sqrt(dx * dx + dy * dy);
  }
  return total;
}

/* Planar shoelace on the local metric frame — accurate enough for the few
   square kilometres an operator operates on. */
function areaM2(coords) {
  if (!coords || coords.length < 4) return 0;
  const ring = coords.slice();
  if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ring.push(ring[0]);
  const f = frame(ring);
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    sum += f.x(ring[i][0]) * f.y(ring[i + 1][1]) - f.x(ring[i + 1][0]) * f.y(ring[i][1]);
  }
  return Math.abs(sum) / 2;
}

function pointInPolygon(pt, coords) {
  const x = pt[0];
  const y = pt[1];
  let inside = false;
  for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
    const xi = coords[i][0],
      yi = coords[i][1],
      xj = coords[j][0],
      yj = coords[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/* Distance from a point to a polyline, in metres. */
function distanceToPathM(pt, coords) {
  const f = frame(coords);
  const px = f.x(pt[0]),
    py = f.y(pt[1]);
  let best = Infinity;
  for (let i = 1; i < coords.length; i++) {
    const ax = f.x(coords[i - 1][0]),
      ay = f.y(coords[i - 1][1]);
    const bx = f.x(coords[i][0]),
      by = f.y(coords[i][1]);
    const dx = bx - ax,
      dy = by - ay;
    let along = 0;
    if (dx !== 0 || dy !== 0) along = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    const cx = ax + along * dx,
      cy = ay + along * dy;
    const d = Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
    if (d < best) best = d;
  }
  return best;
}

/* ─── Notice periods ──────────────────────────────────────────────── */

/* The FOCA layer publishes the notice period as an ISO-8601 duration
   ("P10DT00H" = 10 days). Parse it into days, rounded up. */
function noticeDays(raw) {
  if (raw === undefined || raw === null) return null;
  if (Array.isArray(raw)) raw = raw[0];
  const s = String(raw).trim();
  if (!s || s === 'P0D') return 0;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s);
  if (!m) return null;
  const d = parseInt(m[1] || '0', 10);
  const h = parseInt(m[2] || '0', 10);
  return Math.ceil(d + h / 24);
}

function deadlineFor(startISO, days) {
  if (!startISO || days === null || days === undefined) return null;
  const start = new Date(startISO).getTime();
  if (!isFinite(start)) return null;
  return new Date(start - days * 86400000).toISOString();
}

/* ─── Small helpers ───────────────────────────────────────────────── */

function attrs(f) {
  return (f && (f.properties || f.attributes)) || {};
}

/* The FOCA layer stores several fields as arrays (one entry per
   authority, occasionally more than one). */
function list(v) {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v))
    return v.filter((x) => {
      return x !== null && x !== undefined && String(x).trim() !== '';
    });
  if (String(v).trim() === '') return [];
  return [v];
}

function first(v) {
  const l = list(v);
  return l.length ? String(l[0]).trim() : '';
}

/* The 250 g threshold of EU 2019/947 art. 4 (3) and of the FOCA layer
   (zone_restriction_id MTOM_FROM) is expressed in grams; the operator record
   holds the mass in kilograms. */
function over250g(mtomKg) {
  return Number(mtomKg) > 0.25;
}

function num(v) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = parseFloat(v);
  return isFinite(n) ? n : null;
}

function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}

function hhmm(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!isFinite(d.getTime())) return '—';
  return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ' UTC';
}

function dayOf(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!isFinite(d.getTime())) return '—';
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}

/* ─── Operational category ────────────────────────────────────────── */

/* EU 2019/947 art. 4 — open category, sub-categories A1/A2/A3 by class
   and mass. The class comes from the planner; the mass decides whether a
   class mark is needed at all. */
function openSubcategory(droneClass, mtomKg) {
  const c = String(droneClass || 'C2').toUpperCase();
  const m = Number(mtomKg) || 0;
  if (c === 'C0') return { sub: 'A1', open: true };
  if (c === 'C1') return { sub: 'A2', open: true };
  if (c === 'C2') return { sub: 'A2', open: true };
  if (c === 'C3' || c === 'C4') return { sub: 'A3', open: true };
  return { sub: null, open: false, unknown: true, mass: m };
}

/* Does the mission leave the open category? Each reason cites the rule
   it comes from. */
function categoryBlockers(mission, ctx) {
  const out = [];
  const drone = ctx.drone || {};
  const mtom = Number(drone.mtomKg) || 0;
  const ceiling = Number(mission.maxAltitude) || 0;
  const sub = openSubcategory(drone.droneClass || mission.droneClass, mtom);

  if (ceiling > 120) {
    out.push({
      code: 'ALT',
      severity: BLOCK,
      label: t('Ceiling above 120 m AGL'),
      detail:
        ceiling +
        ' ' +
        t('m AGL exceeds the 120 m limit of the open category; the operation moves to the specific category.'),
      ref: REF.EU_947 + ' art. 4 (1) (a)'
    });
  }
  if (mission.bvlos) {
    out.push({
      code: 'BVLOS',
      severity: BLOCK,
      label: t('Beyond visual line of sight'),
      detail: t('The operation is planned outside the visual line of sight, which the open category does not allow.'),
      ref: REF.EU_947 + ' art. 4 (1) (b)'
    });
  }
  if (mission.overPeople) {
    out.push({
      code: 'CROWD',
      severity: BLOCK,
      label: t('Flight over an assembly of people'),
      detail: t('Flying over an assembly of people is prohibited in the open category.'),
      ref: REF.EU_947 + ' art. 4 (1) (c)'
    });
  }
  if (sub.sub === 'A3' && mission.builtUp === 'yes') {
    out.push({
      code: 'BUILT_UP',
      severity: BLOCK,
      label: t('A3 within 150 m of built-up areas'),
      detail: t(
        'In A3, the flight must stay at least 150 m away from residential, commercial, industrial and recreational areas.'
      ),
      ref: REF.EU_947 + ', ' + t('annex, UAS.OPEN.040')
    });
  }
  if (mission.remoteId === false) {
    out.push({
      code: 'REMOTE_ID',
      severity: BLOCK,
      label: t('No remote identification'),
      detail: t(
        'Direct remote identification of the aircraft is required for operations in controlled airspace and for the network identification provided by the U-space services.'
      ),
      ref: REF.EU_947 + ' art. 16, ' + REF.EU_664
    });
  }
  return { blockers: out, sub };
}

/* Choose the path into the specific category: a standard scenario, a
   pre-defined risk assessment, or a full SORA. The choice is a
   recommendation — the classification of the operation is decided by the
   OFAC (FOCA). */
function specificPath(mission, ctx, blockers) {
  const reasons = blockers.map((b) => {
    return b.code;
  });

  if (reasons.indexOf('CROWD') !== -1) {
    return {
      path: 'SORA',
      label: t('SORA 2.5 — specific risk assessment'),
      detail: t(
        'Neither a standard scenario nor a pre-defined risk assessment covers an operation over an assembly of people; a SORA with mitigations and safety objectives is required.'
      ),
      ref: REF.SORA + ' ; ' + REF.SORA_P1 + ' ; ' + REF.SORA_P2
    };
  }
  if (reasons.indexOf('BVLOS') !== -1 && mission.controlledGroundArea) {
    return {
      path: 'STS-02',
      label: t('STS-02 — BVLOS with observers'),
      detail: t(
        'Only possible with airspace observers, a controlled ground area in a sparsely populated region and a C6-marked UAS. Otherwise: PDRA or SORA.'
      ),
      ref: REF.EU_947 + ' ' + t('appendix 1 (STS-02)')
    };
  }
  if (reasons.length === 0 && mission.controlledGroundArea) {
    return {
      path: 'STS-01',
      label: t('STS-01 — VLOS over a controlled ground area'),
      detail: t('Possible with a C5-marked UAS, or through PDRA-S01 without that marking.'),
      ref: REF.EU_947 + ' ' + t('appendix 1 (STS-01)')
    };
  }
  return {
    path: 'SORA',
    label: t('SORA 2.5 — specific risk assessment'),
    detail: t(
      'The operation is not covered by a standard scenario or a pre-defined risk assessment; a specific risk assessment is required.'
    ),
    ref: REF.SORA
  };
}

/* ─── Operator-side obligations ───────────────────────────────────────── */

/* The obligations the operator itself must hold before any pilot flies:
   operator registration, insurance, remote-pilot competence, aircraft
   marking, land consent. These are checked against the operator record. */
function obligations(mission, ctx) {
  const out = [];
  const op = ctx.operator || {};
  const pilot = ctx.pilot || {};
  const drone = ctx.drone || {};
  const mtom = Number(drone.mtomKg) || 0;

  out.push({
    code: 'REG',
    label: t('Registered UAS operator'),
    status: op.operatorNumber ? OK : BLOCK,
    detail: op.operatorNumber
      ? t('Operator registered under no.') + ' ' + op.operatorNumber + ' (' + REF.REG + ').'
      : t(
          'The operator must be registered on dLIS and hold a UAS operator number; members are then remote pilots, not operators.'
        ),
    ref: REF.REG + ' ; ' + REF.DLIS
  });

  const ins = op.insurance || {};
  const insOk = ins.sumCHF >= 1000000 && (!ins.validUntil || new Date(ins.validUntil).getTime() > Date.now());
  out.push({
    code: 'INS',
    label: t('Third-party liability insurance'),
    status: over250g(mtom) ? (insOk ? OK : BLOCK) : WARN,
    detail: over250g(mtom)
      ? insOk
        ? t('Guaranteed sum CHF') +
          ' ' +
          Number(ins.sumCHF).toLocaleString(lang + '-CH') +
          ' — ' +
          t('cover valid until') +
          ' ' +
          (ins.validUntil || '—') +
          '.'
        : t(
            "Third-party liability with a guaranteed sum of at least CHF 1'000'000, valid in Switzerland, is required for any drone above 250 g."
          )
      : t('Recommended even below 250 g; mandatory as soon as the aircraft carries a sensor recording personal data.'),
    ref: REF.INSURANCE
  });

  const cert = pilot.remotePilotCert;
  const specific = ctx._specific;
  const minAge = specific ? 14 : 12;
  const pilotOk = !!cert && (!pilot.birthYear || new Date().getFullYear() - pilot.birthYear >= minAge);
  out.push({
    code: 'PILOT',
    label: t('Remote pilot competency'),
    status: pilotOk ? OK : BLOCK,
    detail: pilotOk
      ? t('Fitness checked') + ' (' + (cert || '—') + ').'
      : t('No competency certificate recorded for this pilot. Minimum age') + ' : ' + minAge + ' ans.',
    ref: REF.EU_947 + ' ' + t('art. 8') + ' ; ' + REF.VLK_26
  });

  out.push({
    code: 'CLASS',
    label: t('Aircraft class marking'),
    status: drone.droneClass ? OK : WARN,
    detail: drone.droneClass
      ? t('Class') + ' ' + drone.droneClass + ' ' + t('declared.')
      : t('Aircraft class not declared: it determines the Open sub-category and the authorisation route.'),
    ref: REF.EU_945
  });

  out.push({
    code: 'LAND',
    label: t('Consent of the landowner'),
    status: ctx.landConsent ? OK : WARN,
    detail: ctx.landConsent
      ? t('Owner consent recorded for the take-off and landing point.')
      : t(
          'No landowner consent recorded. Off-aerodrome landings fall under private law; the owner’s consent is required.'
        ),
    ref: REF.VLK_FIELDS
  });

  return out;
}

/* ─── Airspace authorisation route ────────────────────────────────── */

/* One zone of the FOCA layer -> one authorisation to obtain.
   The zone is not interpreted: its own wording, its authority and its
   notice period are taken from the official layer. What the engine adds
   is the question "does this zone actually bind this flight?", answered
   from the aircraft mass and the planned ceiling. */
function zoneAuthorizations(mission, ctx, features) {
  const drone = ctx.drone || {};
  const mtom = Number(drone.mtomKg) || 0;
  const ceiling = Number(mission.maxAltitude) || 0;
  const out = [];

  (features || []).forEach((f) => {
    const p = attrs(f);
    const rid = String(p.zone_restriction_id || '');
    if (!rid) return;

    const name = first(p.zone_name_en) || first(p.zone_name_fr) || first(p.zone_name_de) || t('Zone');
    const restriction = first(p.zone_restriction_en) || first(p.zone_restriction_fr) || first(p.zone_restriction_de);
    const message = first(p.zone_message_en) || first(p.zone_message_fr) || first(p.zone_message_de);
    const reason = p.zone_reason_id ? String(p.zone_reason_id) : '';

    const lower = num(p.air_vol_lower_limit);
    const upper = num(p.air_vol_upper_limit);
    const lowerRef = String(p.air_vol_lower_vref || 'AGL').toUpperCase();
    const upperRef = String(p.air_vol_upper_vref || 'AGL').toUpperCase();

    /* Does the flight reach the vertical band of the zone? */
    let reachable = true;
    if (lower !== null && lowerRef === 'AGL' && lower > ceiling) reachable = false;

    /* Does the mass rule apply? */
    let applies = true;
    let rule = 'AUTHORISATION';
    if (rid.indexOf('MTOM_ALL') !== -1) {
      rule = 'PROHIBITION_ALL';
    } else if (rid.indexOf('MTOM_FROM') !== -1) {
      applies = over250g(mtom);
      rule = 'PROHIBITION_OVER_250G';
    } else if (rid.indexOf('CTR') !== -1) {
      applies = over250g(mtom);
      rule = 'CTR_ABOVE_120';
    }

    if (!applies || !reachable) return;

    const authorityName =
      first(p.auth_name_en) || first(p.auth_name_fr) || first(p.auth_name_de) || t('Competent authority');
    const service = first(p.auth_service_en) || first(p.auth_service_fr) || first(p.auth_service_de);
    const email = first(p.auth_email);
    const phone = first(p.auth_phone);
    const url = first(p.auth_url_en) || first(p.auth_url_fr) || first(p.auth_url_de);
    const notice = noticeDays(p.auth_intervalbefore);

    let band = null;
    if (lower !== null || upper !== null) {
      band = {
        lower,
        upper,
        lowerRef,
        upperRef,
        label: (lower !== null ? lower : '—') + ' – ' + (upper !== null ? upper : '—') + ' m ' + upperRef
      };
    }

    let legal = REF.VLK_23;
    if (reason === 'AIR_TRAFFIC' && rule === 'CTR_ABOVE_120') legal = REF.VLK_22 + ' ; ' + REF.EU_947 + ' art. 4 (2)';
    else if (reason === 'AIR_TRAFFIC') legal = REF.VLK_23;
    else if (reason === 'NATURE') legal = REF.VLK_22 + ' ; ' + REF.EU_947 + ' ' + t('art. 5 (prohibited zones)');
    else if (reason === 'MILITARY' || reason === 'ARMY') legal = REF.VLK_24;

    out.push({
      id: 'zone-' + (p.label || f.id || name),
      kind: 'AIRSPACE',
      rule,
      zone: {
        name,
        restrictionId: rid,
        restriction,
        message,
        reason,
        band,
        permanent: String(p.time_permanent || '') === 'Yes',
        start: p.time_start || null,
        end: p.time_end || null,
        periodDay: p.period_day || null,
        periodStart: p.period_start || null,
        periodEnd: p.period_end || null
      },
      authority: {
        name: authorityName,
        service,
        email,
        phone,
        url
      },
      legalBasis: legal,
      noticePeriodDays: notice,
      noticePeriodRaw: first(p.auth_intervalbefore),
      deadline: deadlineFor(ctx.start, notice),
      status: 'REQUIRED',
      conditions: []
    });
  });

  /* Two zones handled by the same counter are one request, not two.
     The counter is identified by its contact details first: the Zurich
     aerodrome perimeter names "Flughafen Zürich AG / Skyguide" while the
     CTR zone names "Skyguide", but both are answered by the same
     special-flight office. */
  const merged = [];
  const byAuthority = {};
  out.forEach((a) => {
    const key =
      (a.authority.email ? a.authority.email.toLowerCase() : '') ||
      (a.authority.url ? a.authority.url.toLowerCase() : '') ||
      a.authority.name + '|' + a.authority.service;
    if (!byAuthority[key]) {
      byAuthority[key] = a;
      a.zones = [a.zone];
      merged.push(a);
    } else {
      const target = byAuthority[key];
      target.zones.push(a.zone);
      if ((a.noticePeriodDays || 0) > (target.noticePeriodDays || 0)) {
        target.noticePeriodDays = a.noticePeriodDays;
        target.noticePeriodRaw = a.noticePeriodRaw;
        target.deadline = a.deadline;
      }
    }
  });
  merged.forEach((a) => {
    a.zoneCount = a.zones.length;
    a.zoneNames = a.zones.map((z) => {
      return z.name;
    });
  });
  return merged;
}

/* The category authorisation itself, when the operation leaves the open
   category. It is filed with the OFAC and is independent from the
   airspace permissions. */
function categoryAuthorization(mission, ctx, path) {
  if (!path || path.path === 'OPEN') return null;
  return {
    id: 'category-specific',
    kind: 'CATEGORY',
    rule: 'SPECIFIC',
    zone: null,
    authority: {
      name: t('Federal Office of Civil Aviation (FOCA)'),
      service: t('Unmanned aircraft section'),
      email: '',
      phone: '',
      url: 'https://www.bazl.admin.ch'
    },
    legalBasis: REF.EU_947 + ' ' + t('art. 5 and 11') + ' ; ' + REF.SORA + ' ; ' + REF.VLK_22,
    noticePeriodDays: 30,
    noticePeriodRaw: null,
    deadline: deadlineFor(ctx.start, 30),
    status: 'REQUIRED',
    conditions: [],
    path
  };
}

/* ─── Dossier ─────────────────────────────────────────────────────── */

/* The file that is handed to the authority: operator, aircraft, pilot,
   operation, airspace findings, compliance and declarations. It follows
   the wording of the FOCA application forms so it can be pasted into
   them without rework. */
function buildDossier(mission, ctx, evaluation) {
  const op = ctx.operator || {};
  const drone = ctx.drone || {};
  const pilot = ctx.pilot || {};
  const hub = ctx.hub || {};
  const m = evaluation.metrics;

  return {
    meta: {
      generatedAt: new Date().toISOString(),
      reference: ctx.slotReference || null,
      generator: t('Luavi Operations — OperationsRules')
    },
    A_general_information: {
      operator_name: op.name || '',
      operator_registration_number: op.operatorNumber || '',
      operator_nature: op.legalForm || t('Association'),
      uid: op.uid || '',
      operational_point_of_contact: pilot.name || '',
      operational_point_of_contact_email: pilot.email || '',
      operational_point_of_contact_phone: pilot.phone || '',
      billing_address: op.address || '',
      insurance_confirmed_on_dlis: !!op.operatorNumber
    },
    B_uas_and_technical_information: {
      manufacturer: drone.maker || '',
      model: drone.model || drone.label || '',
      type: t('Other UAS'),
      tethered: !!drone.tethered,
      maximum_characteristic_dimension_m: drone.dimensionM || null,
      maximum_take_off_mass_kg: drone.mtomKg || null,
      class_mark: drone.droneClass || '',
      remote_id_capable: drone.remoteId !== false,
      operational_category: evaluation.category,
      sub_category: evaluation.subcategory
    },
    C_operation: {
      description: mission.flightType === 'Area' ? t('Area survey (polygonal volume)') : t('Linear path'),
      flight_type: mission.flightType || '',
      area_or_length: mission.flightType === 'Area' ? m.areaHa + ' ha' : m.lengthM + ' m',
      perimeter_m: m.perimeterM,
      volume_ceiling_agl_m: mission.maxAltitude,
      contingency_buffer_m: mission.contingencyBuffer,
      ground_risk_buffer_m: mission.groundRiskBuffer,
      pattern: mission.pattern || '',
      line_spacing_m: mission.lineSpacing || null,
      start_utc: ctx.start || null,
      end_utc: ctx.end || null,
      duration_s: m.durationS,
      distance_m: m.distanceM,
      wind_limit_ms: Number(mission.windSpeed) || 0,
      wind_from_deg: Number(mission.windFrom) || 0,
      geometry: mission.coordinates,
      geometry_shape: mission.shape
    },
    D_airspace: {
      coverage: ctx.coverage || 'unknown',
      zones_examined: evaluation.zonesFound,
      zones_requiring_authorisation: evaluation.authorizations.length,
      zones: (evaluation.authorizations || []).map((a) => {
        return {
          name: a.zoneNames ? a.zoneNames.join(', ') : null,
          restriction: a.zone ? a.zone.restriction : null,
          vertical_band: a.zone ? a.zone.band : null,
          authority: a.authority.name,
          notice_period_days: a.noticePeriodDays,
          deadline_utc: a.deadline
        };
      }),
      daily_bulletin_checked: false,
      daily_bulletin_reference: t('DABS (Daily Airspace Bulletin Switzerland) — to be checked on the day of the flight')
    },
    E_compliance: {
      classification_path: evaluation.path ? evaluation.path.label : t('Open category'),
      classification_reference: evaluation.path ? evaluation.path.ref : REF.EU_947 + ' art. 4',
      obligations: (evaluation.obligations || []).map((o) => {
        return { code: o.code, label: o.label, status: o.status, reference: o.ref };
      })
    },
    F_declarations: [
      t("The operator holds an insurance with a guaranteed sum of at least CHF 1'000'000 valid in Switzerland."),
      t('The remote pilot holds the competence required for the sub-category of the operation.'),
      t(
        'The volume described above, the maximum height and the time window are those of the flight that will be carried out.'
      ),
      t('The daily airspace bulletin (DABS) and any temporary restriction are checked before take-off.'),
      t('The flight is logged and the flown track is compared with the authorised volume.')
    ],
    hub: {
      name: hub.name || '',
      address: hub.address || '',
      lat: hub.lat || null,
      lon: hub.lon || null
    }
  };
}

/* ─── Standing authorisations ─────────────────────────────────────── */

/* An operator that holds a standing authorisation for a volume does not file
   a request per flight: the permission already exists, and the slot only
   has to stay inside the conditions of the standing authorisation. A
   standing authorisation names the zones it covers — it is granted for a
   given volume, not for a given day. */
function standingFor(ctx, zoneId) {
  const list = (ctx && ctx.standing) || [];
  for (let i = 0; i < list.length; i++) {
    const st = list[i];
    if (st.validUntil && new Date(st.validUntil).getTime() < Date.now()) continue;
    const covered = st.coveredZones || [];
    for (let j = 0; j < covered.length; j++) {
      if (String(covered[j]) === String(zoneId)) return st;
    }
  }
  return null;
}

/* Does the flight respect the conditions attached to a standing
   authorisation (ceiling, window)? */
function standingSatisfied(st, mission, ctx) {
  if (!st) return { ok: false, reason: t('No applicable standing authorisation.') };
  const reasons = [];
  if (st.ceiling && Number(mission.maxAltitude) > Number(st.ceiling)) {
    reasons.push('plafond ' + st.ceiling + ' ' + t('m AGL exceeded') + ' (' + mission.maxAltitude + ' m).');
  }
  if (ctx.start && st.window && st.window.from && st.window.to) {
    const h = new Date(ctx.start).getUTCHours();
    const from = Number(st.window.from),
      to = Number(st.window.to);
    if (h < from || h > to) {
      reasons.push(t('time slot') + ' ' + st.window.from + '–' + st.window.to + ' ' + t('UTC outside the conditions.'));
    }
  }
  return { ok: reasons.length === 0, reason: reasons.join(' ') };
}

/* ─── Flown track against the authorised volume ────────────────────── */

/* Normalise the two shapes a track can arrive in: the parallel arrays of
   the simulator (flightSamples) or a list of points. */
function normaliseSamples(samples) {
  if (!samples) return [];
  if (Array.isArray(samples)) {
    return samples
      .map((s) => {
        return {
          t: Number(s.t) || 0,
          lon: Number(s.lon !== undefined ? s.lon : s.longitude),
          lat: Number(s.lat !== undefined ? s.lat : s.latitude),
          agl: Number(s.agl !== undefined ? s.agl : s.height),
          d: Number(s.d) || 0
        };
      })
      .filter((s) => {
        return isFinite(s.lon) && isFinite(s.lat);
      });
  }
  const out = [];
  const n = (samples.lon || []).length;
  for (let i = 0; i < n; i++) {
    out.push({
      t: Number(samples.t ? samples.t[i] : i) || 0,
      lon: Number(samples.lon[i]),
      lat: Number(samples.lat[i]),
      agl: Number(samples.agl ? samples.agl[i] : 0),
      d: Number(samples.d ? samples.d[i] : 0)
    });
  }
  return out;
}

/* Compare the flown track with what was authorised: the footprint, the
   ceiling and the time window. This is the conformity note the operator
   keeps — and the first thing an authority asks for after an incident. */
function deviationCheck(mission, ctx, samples) {
  const pts = normaliseSamples(samples);
  const deviations = [];
  const stats = { samples: pts.length, distanceM: 0, durationS: 0, maxAgl: null, minAgl: null };

  if (!pts.length) {
    return {
      status: 'NO_DATA',
      deviations: [
        { code: 'NO_TRACK', label: t('No flight track'), detail: t('No track was provided for this flight.') }
      ],
      stats
    };
  }

  const buffer = Number(mission.contingencyBuffer) || 0;
  const ceiling = Number(mission.maxAltitude) || 120;
  const coords = mission.coordinates || [];

  let maxAgl = -Infinity,
    minAgl = Infinity,
    lastD = 0;
  pts.forEach((p) => {
    if (p.agl > maxAgl) maxAgl = p.agl;
    if (p.agl < minAgl) minAgl = p.agl;
    if (p.d > lastD) lastD = p.d;

    if (coords.length > 1) {
      const outside =
        mission.shape === 'Line'
          ? distanceToPathM([p.lon, p.lat], coords) > buffer
          : !pointInPolygon([p.lon, p.lat], coords) && distanceToPathM([p.lon, p.lat], coords) > buffer;
      if (outside) {
        deviations.push({
          code: 'FOOTPRINT',
          label: t('Outside the authorised volume'),
          detail: t('Track point outside the authorised flight area (contingency buffer') + ' ' + buffer + ' m).',
          at: p.t,
          lon: p.lon,
          lat: p.lat
        });
      }
    }
    if (p.agl > ceiling + 1) {
      deviations.push({
        code: 'CEILING',
        label: t('Ceiling exceeded'),
        detail:
          t('Flight height') +
          ' ' +
          Math.round(p.agl) +
          ' ' +
          t('m AGL, authorised ceiling') +
          ' ' +
          ceiling +
          ' ' +
          t('m AGL.'),
        at: p.t,
        lon: p.lon,
        lat: p.lat
      });
    }
  });

  stats.maxAgl = Math.round(maxAgl);
  stats.minAgl = Math.round(minAgl);
  stats.distanceM = Math.round(lastD);
  stats.durationS = Math.round(pts[pts.length - 1].t - pts[0].t);

  if (ctx.start && ctx.end) {
    const t0 = new Date(ctx.start).getTime() / 1000;
    const t1 = new Date(ctx.end).getTime() / 1000;
    const first = t0 + pts[0].t;
    const last = t0 + pts[pts.length - 1].t;
    if (first < t0 - 60) {
      deviations.push({
        code: 'WINDOW',
        label: t('Take-off before the authorised window'),
        detail:
          t('Start of the flight') +
          ' ' +
          hhmm(new Date(first * 1000).toISOString()) +
          ', ' +
          t('window from') +
          ' ' +
          hhmm(ctx.start) +
          '.',
        at: pts[0].t
      });
    }
    if (last > t1 + 60) {
      deviations.push({
        code: 'WINDOW',
        label: t('End after the authorised window'),
        detail:
          t('End of the flight') +
          ' ' +
          hhmm(new Date(last * 1000).toISOString()) +
          ', ' +
          t('window until') +
          ' ' +
          hhmm(ctx.end) +
          '.',
        at: pts[pts.length - 1].t
      });
    }
  }

  /* One entry per kind, with the first occurrence kept. */
  const seen = {};
  const unique = deviations.filter((d) => {
    if (seen[d.code]) return false;
    seen[d.code] = true;
    return true;
  });

  return {
    status: unique.length ? 'DEVIATION' : 'CONFORM',
    deviations: unique,
    stats
  };
}

/* ─── Evaluation ──────────────────────────────────────────────────── */

function normalizeMission(mission) {
  const m = {
    shape: mission.shape || 'Polygon',
    flightType: mission.flightType || 'Area',
    droneClass: mission.droneClass || 'C2',
    coordinates: mission.coordinates || null,
    centroid: mission.centroid || null,
    maxAltitude: Number(mission.maxAltitude) || 120,
    contingencyBuffer: Number(mission.contingencyBuffer) || 0,
    groundRiskBuffer: Number(mission.groundRiskBuffer) || 0,
    pattern: mission.pattern || 'survey',
    lineSpacing: Number(mission.lineSpacing) || 40,
    windSpeed: Number(mission.windSpeed) || 0,
    windFrom: Number(mission.windFrom) || 0,
    bvlos: !!mission.bvlos,
    overPeople: !!mission.overPeople,
    controlledGroundArea: !!mission.controlledGroundArea,
    assembly: mission.assembly || 'no',
    builtUp: mission.builtUp || 'no',
    remoteId: mission.remoteId !== false
  };
  return m;
}

function metricsOf(mission) {
  const out = { areaHa: 0, lengthM: 0, perimeterM: 0, durationS: 0, distanceM: 0, bbox: null };
  if (!mission.coordinates || !mission.coordinates.length) return out;
  const coords = mission.coordinates;
  out.bbox = bbox(coords);
  if (mission.shape === 'Line') {
    out.lengthM = Math.round(lengthM(coords));
    out.distanceM = out.lengthM;
  } else {
    out.areaHa = +(areaM2(coords) / 10000).toFixed(2);
    out.perimeterM = Math.round(lengthM(coords));
    out.distanceM = out.perimeterM;
  }
  /* A rough duration at the generic 12 m/s cruise of the flight model —
     the simulator refines it with the real profile. */
  const cruise = 12;
  let path = mission.shape === 'Line' ? out.lengthM : out.perimeterM;
  if (mission.pattern === 'survey') {
    const lines = Math.max(1, Math.round((out.areaHa * 10000) / Math.max(5, mission.lineSpacing)));
    path = out.perimeterM + lines * out.lengthM * 0.6;
  }
  out.durationS = Math.round(path / cruise);
  return out;
}

/* The entry point. */
function evaluate(mission, ctx) {
  ctx = ctx || {};
  const m = normalizeMission(mission);
  const nowMs = ctx.now ? new Date(ctx.now).getTime() : Date.now();
  const metrics = metricsOf(m);

  const cls = categoryBlockers(m, ctx);
  const specific = cls.blockers.length > 0;
  const path = specific
    ? specificPath(m, ctx, cls.blockers)
    : {
        path: 'OPEN',
        label: t('Open category') + ' — ' + (cls.sub.sub || '—'),
        detail: t(
          'The operation complies with the flight rules of the Open category; no FOCA operational authorisation is required.'
        ),
        ref: REF.EU_947 + ' art. 4'
      };

  ctx._specific = specific;
  const obs = obligations(m, ctx);

  let zoneAuths = zoneAuthorizations(m, ctx, ctx.zones || []);
  /* A zone covered by a standing authorisation of the operator does not need
     a new request, provided the flight respects its conditions. */
  const covered = [];
  const remaining = [];
  zoneAuths.forEach((a) => {
    const st = standingFor(ctx, a.id);
    if (!st) {
      remaining.push(a);
      return;
    }
    const sat = standingSatisfied(st, m, ctx);
    if (sat.ok) {
      a.coveredBy = { id: st.id, name: st.name, reference: st.reference, authority: st.authority };
      covered.push(a);
    } else {
      a.standingRefused = sat.reason;
      remaining.push(a);
    }
  });
  zoneAuths = remaining;
  const catAuth = categoryAuthorization(m, ctx, specific ? path : null);
  const authorizations = (catAuth ? [catAuth] : []).concat(zoneAuths);

  /* Deadlines, sorted: the earliest one drives the booking. */
  const deadlines = authorizations
    .map((a) => {
      return {
        id: a.id,
        label: a.authority.name + (a.authority.service ? ' — ' + a.authority.service : ''),
        due: a.deadline,
        noticeDays: a.noticePeriodDays,
        overdue: a.deadline ? new Date(a.deadline).getTime() < nowMs : false
      };
    })
    .sort((x, y) => {
      if (!x.due) return 1;
      if (!y.due) return -1;
      return new Date(x.due).getTime() - new Date(y.due).getTime();
    });

  /* Readiness. */
  const reasons = [];
  let level = 'READY';
  function downgrade(l, why) {
    if (level === 'READY' || l === 'BLOCKED') level = l;
    reasons.push(why);
  }

  obs.forEach((o) => {
    if (o.status === BLOCK) downgrade('BLOCKED', o.label + ' — ' + o.detail);
    else if (o.status === WARN) downgrade('CONDITIONAL', o.label);
  });
  if (specific) downgrade('CONDITIONAL', t('FOCA operational authorisation required for the specific category.'));
  zoneAuths.forEach((a) => {
    downgrade(
      'CONDITIONAL',
      t('Authorisation to obtain') +
        ' : ' +
        a.authority.name +
        (a.authority.service ? ' (' + a.authority.service + ')' : '')
    );
    if (a.deadline && new Date(a.deadline).getTime() < nowMs) {
      downgrade(
        'BLOCKED',
        t('Notice period missed for') + ' ' + a.authority.name + ' (' + t('deadline') + ' ' + dayOf(a.deadline) + ').'
      );
    }
  });
  if (m.assembly === 'unknown') downgrade('CONDITIONAL', t('Presence of an assembly of people to be verified.'));
  if (cls.sub.sub === 'A3' && m.builtUp === 'unknown')
    downgrade('CONDITIONAL', t('150 m distance from built-up areas to be verified.'));
  if (ctx.scanned === false) downgrade('CONDITIONAL', t('Uncontrolled airspace: no zone analysis available.'));
  if ((ctx.coverage || 'full') !== 'full') {
    downgrade(
      'BLOCKED',
      t('The Swiss airspace layers do not cover this area: the mission cannot be declared compliant.')
    );
  }
  if (!m.coordinates || m.coordinates.length < 2) {
    downgrade('BLOCKED', t('No flight geometry defined.'));
  }

  const evaluation = {
    category: specific ? 'SPECIFIC' : 'OPEN',
    subcategory: specific ? null : cls.sub.sub,
    path,
    blockers: cls.blockers,
    obligations: obs,
    authorizations,
    deadlines,
    metrics,
    ceiling: m.maxAltitude,
    zonesFound: (ctx.zones || []).length,
    coveredByStanding: covered,
    coverage: ctx.coverage || 'full',
    readiness: { level, reasons },
    dossier: null
  };
  evaluation.dossier = buildDossier(m, ctx, evaluation);
  return evaluation;
}

export {
  REF,
  OK,
  WARN,
  BLOCK,
  evaluate,
  noticeDays,
  deadlineFor,
  openSubcategory,
  over250g,
  standingFor,
  standingSatisfied,
  deviationCheck,
  normaliseSamples,
  metricsOf,
  areaM2,
  lengthM,
  pointInPolygon,
  distanceToPathM,
  bbox,
  hhmm,
  dayOf
};
