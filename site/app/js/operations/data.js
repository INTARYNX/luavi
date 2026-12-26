/* OperationsData — data model of the Luavi Operations module.

   The operator is a legal structure before it is a piece of software: it is
   the organisation registered with the OFAC as the UAS operator, it holds the
   insurance and the operating authorisations, and its members are the remote
   pilots. Everything the module stores mirrors that division of roles:

     operator  the operator record (registration number, insurance)
     hubs      the flight positions the operator operates from
     fleet     the aircraft, with the class mark that drives the category
     members   the remote pilots and the instructors
     slots     a booked flight: geometry, window, aircraft, pilot — and the
               authorisations that flight needs
     standing  the standing authorisations the operator holds for a volume
     logbook   the flown flights and their conformity

   State is kept in localStorage so the module works without a server; the
   shape of the records is the shape an API would return. */

import { t } from '../shared/i18n.js';

const KEY = 'luavi.operations.v1';
/* Key used when the module was called the flying club: still read once. */
const LEGACY_KEY = 'luavi.club.v1';

const ROLES = ['Pilot', 'Instructor', 'Administrator', 'Observer'];
const LEGACY_ROLES = {
  Pilote: 'Pilot',
  Instructeur: 'Instructor',
  Administrateur: 'Administrator',
  Observateur: 'Observer'
};
const SLOT_STATUS = ['DRAFT', 'PENDING', 'AUTHORISED', 'REFUSED', 'FLOWN', 'CANCELLED'];

function uid(prefix) {
  return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

function at(dayOffset, hour, minute) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute || 0, 0, 0);
  return d.toISOString();
}

function seed() {
  return {
    version: 1,
    demo: true,
    operator: {
      id: 'operator-lausanne',
      name: t('Example Flying Club (FICTITIOUS)'),
      legalForm: t('Association'),
      uid: 'CHE-000.000.000',
      operatorNumber: 'DEMO-0000',
      address: t('Fictitious address, 1000 Lausanne'),
      phone: '+41 00 000 00 00',
      email: 'contact@example.ch',
      insurance: {
        insurer: t('Fictitious insurer'),
        policy: 'DEMO-POLICE',
        sumCHF: 2000000,
        validUntil: '2027-06-30'
      },
      landConsent: true
    },
    hubs: [
      {
        id: 'hub-blecherette',
        name: t('Flight site A (fictitious)'),
        address: t('Fictitious address, 1000 Lausanne'),
        lat: 46.5483,
        lon: 6.6315,
        note: t('Example: owner consent recorded.')
      },
      {
        id: 'hub-pully',
        name: t('Flight site B (fictitious)'),
        address: t('Fictitious address, 1009 Pully'),
        lat: 46.4952,
        lon: 6.6628,
        note: t('Farmland, owner consent recorded.')
      }
    ],
    fleet: [
      {
        id: 'd-m350',
        label: 'DJI Matrice 350 RTK',
        maker: 'DJI',
        model: 'Matrice 350 RTK',
        mtomKg: 6.47,
        droneClass: 'C3',
        remoteId: true,
        status: 'available',
        note: t('RMSE sensor, Zenmuse payload.')
      },
      {
        id: 'd-m3e',
        label: 'DJI Mavic 3 Enterprise',
        maker: 'DJI',
        model: 'Mavic 3E',
        mtomKg: 1.05,
        droneClass: 'C2',
        remoteId: true,
        status: 'available',
        note: t('Thermal camera 640x512.')
      },
      {
        id: 'd-mini',
        label: 'DJI Mini 4 Pro',
        maker: 'DJI',
        model: 'Mini 4 Pro',
        mtomKg: 0.249,
        droneClass: 'C0',
        remoteId: true,
        status: 'maintenance',
        note: t('Propeller replacement in progress.')
      }
    ],
    members: [
      {
        id: 'm-martin',
        name: 'Nicolas Martin',
        email: 'nicolas.martin@example.ch',
        phone: '+41 00 000 00 00',
        roles: ['Pilot', 'Administrator'],
        remotePilotCert: 'DEMO-A2',
        birthYear: 1990,
        active: true
      },
      {
        id: 'm-rochat',
        name: 'Sophie Rochat',
        email: 'sophie.rochat@example.ch',
        phone: '+41 00 000 00 00',
        roles: ['Instructor', 'Pilot'],
        remotePilotCert: 'DEMO-A3',
        birthYear: 1986,
        active: true
      },
      {
        id: 'm-favre',
        name: 'Marc Favre',
        email: 'marc.favre@example.ch',
        phone: '+41 00 000 00 00',
        roles: ['Pilot'],
        remotePilotCert: 'DEMO-A1',
        birthYear: 1995,
        active: true
      },
      {
        id: 'm-bruni',
        name: 'Léa Bruni',
        email: 'lea.bruni@example.ch',
        phone: '',
        roles: ['Pilot'],
        remotePilotCert: '',
        birthYear: 2007,
        active: true
      }
    ],
    standing: [
      {
        id: 'st-lausanne',
        name: t('Standing authorisation (fictitious)'),
        reference: 'DEMO-SF-0001',
        authority: t('Fictitious authority (demonstration)'),
        hubId: 'hub-blecherette',
        ceiling: 120,
        coveredZones: [],
        grantedAt: '2026-01-08T00:00:00.000Z',
        validUntil: '2027-01-08T00:00:00.000Z',
        conditions: [
          t('Daytime flights only (08:00–20:00 local time).'),
          t('Maximum height 120 m AGL, VLOS at all times.'),
          t('Flight area limited to the western sector of runway 14/32.'),
          t('Air navigation service clearance for every flight.')
        ]
      }
    ],
    slots: [
      {
        id: 's-today-1',
        hubId: 'hub-blecherette',
        droneId: 'd-m350',
        pilotId: 'm-martin',
        start: at(0, 9, 0),
        end: at(0, 10, 0),
        status: 'AUTHORISED',
        reference: 'CLB-2026-0001',
        createdAt: at(-6, 14, 0),
        mission: {
          shape: 'Polygon',
          flightType: 'Area',
          droneClass: 'C3',
          coordinates: [
            [6.6235, 46.5455],
            [6.6405, 46.5455],
            [6.6405, 46.5535],
            [6.6235, 46.5535],
            [6.6235, 46.5455]
          ],
          centroid: [6.632, 46.5495],
          maxAltitude: 120,
          contingencyBuffer: 30,
          groundRiskBuffer: 60,
          pattern: 'survey',
          lineSpacing: 40,
          windSpeed: 2,
          windFrom: 220
        },
        authorizations: {},
        notes: t('Runway survey — qualification flight of the new instructor.'),
        log: [
          { at: at(-6, 14, 2), actor: 'Nicolas Martin', action: t('Created'), note: t('Slot requested.') },
          { at: at(-5, 9, 10), actor: 'Nicolas Martin', action: t('Submitted'), note: t('File sent (example).') }
        ]
      },
      {
        id: 's-today-2',
        hubId: 'hub-blecherette',
        droneId: 'd-m3e',
        pilotId: 'm-rochat',
        start: at(0, 11, 0),
        end: at(0, 12, 30),
        status: 'PENDING',
        reference: 'CLB-2026-0002',
        createdAt: at(-3, 16, 30),
        mission: {
          shape: 'Polygon',
          flightType: 'Area',
          droneClass: 'C2',
          coordinates: [
            [6.612, 46.538],
            [6.628, 46.538],
            [6.628, 46.5455],
            [6.612, 46.5455],
            [6.612, 46.538]
          ],
          centroid: [6.62, 46.5418],
          maxAltitude: 120,
          contingencyBuffer: 30,
          groundRiskBuffer: 60,
          pattern: 'perimeter',
          lineSpacing: 40,
          windSpeed: 3,
          windFrom: 200
        },
        authorizations: {
          'zone-3328011': {
            status: 'SUBMITTED',
            submittedAt: at(-3, 16, 40),
            reference: 'DEMO-IN-0002',
            note: t('Digital exemption request.')
          }
        },
        notes: t('Thermal inspection of the terminal façades.'),
        log: [
          { at: at(-3, 16, 31), actor: 'Sophie Rochat', action: t('Created'), note: t('Slot requested.') },
          { at: at(-3, 16, 40), actor: 'Sophie Rochat', action: t('Submitted'), note: t('Sent (example).') }
        ]
      },
      {
        id: 's-tomorrow',
        hubId: 'hub-pully',
        droneId: 'd-m350',
        pilotId: 'm-favre',
        start: at(1, 14, 0),
        end: at(1, 15, 30),
        status: 'DRAFT',
        reference: 'CLB-2026-0003',
        createdAt: at(0, 8, 15),
        mission: {
          shape: 'Polygon',
          flightType: 'Area',
          droneClass: 'C3',
          coordinates: [
            [6.652, 46.488],
            [6.672, 46.488],
            [6.672, 46.502],
            [6.652, 46.502],
            [6.652, 46.488]
          ],
          centroid: [6.662, 46.495],
          maxAltitude: 100,
          contingencyBuffer: 30,
          groundRiskBuffer: 60,
          pattern: 'survey',
          lineSpacing: 35,
          windSpeed: 1,
          windFrom: 180
        },
        authorizations: {},
        notes: t('Mapping of the neighbouring plot, to be confirmed.'),
        log: [{ at: at(0, 8, 15), actor: 'Marc Favre', action: t('Created'), note: t('Slot requested.') }]
      },
      {
        id: 's-yesterday',
        hubId: 'hub-blecherette',
        droneId: 'd-m3e',
        pilotId: 'm-martin',
        start: at(-1, 10, 0),
        end: at(-1, 11, 0),
        status: 'FLOWN',
        reference: 'CLB-2026-0000',
        createdAt: at(-8, 10, 0),
        mission: {
          shape: 'Polygon',
          flightType: 'Area',
          droneClass: 'C2',
          coordinates: [
            [6.626, 46.546],
            [6.638, 46.546],
            [6.638, 46.552],
            [6.626, 46.552],
            [6.626, 46.546]
          ],
          centroid: [6.632, 46.549],
          maxAltitude: 120,
          contingencyBuffer: 30,
          groundRiskBuffer: 60,
          pattern: 'survey',
          lineSpacing: 40,
          windSpeed: 2,
          windFrom: 210
        },
        authorizations: {},
        notes: t('Routine flight — compliant.'),
        type: 'flight',
        log: [
          {
            at: at(-1, 11, 5),
            actor: 'Nicolas Martin',
            action: t('Flight carried out'),
            note: t('Track matches the authorised volume.')
          }
        ],
        flight: {
          flownAt: at(-1, 10, 0),
          durationS: 3420,
          distanceM: 2840,
          maxAglM: 118,
          verdict: 'CONFORM',
          deviations: []
        }
      },
      {
        id: 's-maint',
        hubId: 'hub-blecherette',
        droneId: 'd-mini',
        pilotId: 'm-martin',
        start: at(2, 9, 0),
        end: at(2, 12, 0),
        type: 'maintenance',
        status: 'DRAFT',
        reference: 'CLB-2026-M001',
        createdAt: at(-1, 10, 5),
        mission: null,
        authorizations: {},
        notes: t('Propeller replacement — aircraft grounded, no airspace authorisation required.'),
        log: [{ at: at(-1, 10, 6), actor: 'Nicolas Martin', action: t('Created'), note: t('Scheduled grounding.') }]
      }
    ],
    logbook: [],
    sora: null
  };
}

/* ── Persistence ─────────────────────────────────────────────────── */

function load() {
  try {
    let raw = localStorage.getItem(KEY);
    let migrated = false;
    if (!raw) {
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) {
        raw = legacy;
        migrated = true;
      }
    }
    if (!raw) return seed();
    const parsed = JSON.parse(raw);
    if (!parsed) return unreadable(raw);
    if (!parsed.operator && parsed.club) {
      parsed.operator = parsed.club;
      delete parsed.club;
      migrated = true;
    }
    if (!parsed.operator) return unreadable(raw);
    for (const member of parsed.members || []) {
      /* Roles used to be stored as French labels. */
      const renamed = (member.roles || []).map((role) => LEGACY_ROLES[role] || role);
      if (renamed.some((role, i) => role !== member.roles[i])) migrated = true;
      member.roles = renamed;
    }
    if (!parsed.sora) parsed.sora = null;
    /* The records are written back under the new key: the module does
       not read the old one twice. */
    if (migrated) save(parsed);
    return parsed;
  } catch (e) {
    return unreadable(localStorage.getItem(KEY));
  }
}

/* Data that cannot be read is set aside before anything overwrites it. */
let recovered = null;
function unreadable(raw) {
  if (raw) {
    recovered = KEY + '.illisible.' + Date.now();
    try {
      localStorage.setItem(recovered, raw);
    } catch (e) {
      recovered = null;
      readOnly = true;
    }
  }
  return seed();
}
let readOnly = false;

function save(state) {
  if (readOnly) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    return false;
  }
}

/* A blank operator, for someone who enters their own data. */
function empty() {
  const s = seed();
  s.demo = false;
  s.operator = {
    id: 'operator',
    name: '',
    legalForm: '',
    uid: '',
    operatorNumber: '',
    address: '',
    phone: '',
    email: '',
    insurance: { insurer: '', policy: '', sumCHF: 0, validUntil: '' },
    landConsent: false
  };
  ['hubs', 'fleet', 'members', 'standing', 'slots'].forEach((k) => {
    s[k] = [];
  });
  s.sora = null;
  return s;
}

function reset() {
  const s = seed();
  save(s);
  return s;
}

/* ── Lookups ─────────────────────────────────────────────────────── */

function member(state, id) {
  return (
    state.members.filter((m) => {
      return m.id === id;
    })[0] || null
  );
}
function drone(state, id) {
  return (
    state.fleet.filter((d) => {
      return d.id === id;
    })[0] || null
  );
}
function hub(state, id) {
  return (
    state.hubs.filter((h) => {
      return h.id === id;
    })[0] || null
  );
}
function slot(state, id) {
  return (
    state.slots.filter((s) => {
      return s.id === id;
    })[0] || null
  );
}

/* ── Slots ───────────────────────────────────────────────────────── */

/* Two flights cannot share an aircraft at the same time. The check
   ignores the slot itself so a slot can be moved onto a free window. */
function conflict(state, candidate, ignoreId) {
  return (
    state.slots.filter((s) => {
      if (s.id === ignoreId) return false;
      if (s.droneId !== candidate.droneId) return false;
      if (s.status === 'CANCELLED') return false;
      const a = new Date(candidate.start).getTime();
      const b = new Date(candidate.end).getTime();
      const x = new Date(s.start).getTime();
      const y = new Date(s.end).getTime();
      return a < y && b > x;
    })[0] || null
  );
}

function nextReference(state) {
  const year = new Date().getFullYear();
  const n = state.slots.length + 1;
  return 'CLB-' + year + '-' + String(n).padStart(4, '0');
}

function createSlot(state, data) {
  const slot = {
    id: uid('s'),
    hubId: data.hubId,
    droneId: data.droneId,
    pilotId: data.pilotId,
    start: data.start,
    end: data.end,
    /* A slot is either a flight — which carries an authorisation chain —
       or an immobilisation of the aircraft, which carries none. */
    type: data.type || 'flight',
    status: 'DRAFT',
    reference: nextReference(state),
    createdAt: new Date().toISOString(),
    mission: data.mission || null,
    authorizations: {},
    notes: data.notes || '',
    log: [
      {
        at: new Date().toISOString(),
        actor: data.actor || t('Member'),
        action: t('Created'),
        note: t('Slot requested.')
      }
    ]
  };
  state.slots.push(slot);
  return slot;
}

function updateSlot(state, id, patch) {
  const s = slot(state, id);
  if (!s) return null;
  Object.keys(patch).forEach((k) => {
    s[k] = patch[k];
  });
  return s;
}

function removeSlot(state, id) {
  state.slots = state.slots.filter((s) => {
    return s.id !== id;
  });
}

/* Record a step in the authorisation workflow of a slot. */
function setAuthorization(state, slotId, authId, patch) {
  const s = slot(state, slotId);
  if (!s) return null;
  s.authorizations = s.authorizations || {};
  const current = s.authorizations[authId] || { status: 'REQUIRED' };
  s.authorizations[authId] = Object.assign({}, current, patch);
  return s.authorizations[authId];
}

function addLogEntry(state, slotId, entry) {
  const s = slot(state, slotId);
  if (!s) return;
  s.log = s.log || [];
  s.log.push(Object.assign({ at: new Date().toISOString() }, entry));
}

/* ── Operator records ────────────────────────────────────────────────── */

function upsertMember(state, data) {
  if (data.id) {
    const existing = member(state, data.id);
    if (!existing) return null;
    Object.keys(data).forEach((k) => {
      existing[k] = data[k];
    });
    return existing;
  }
  const record = {
    id: uid('m'),
    name: data.name || '',
    email: data.email || '',
    phone: data.phone || '',
    roles: data.roles && data.roles.length ? data.roles : ['Pilot'],
    remotePilotCert: data.remotePilotCert || '',
    birthYear: data.birthYear || null,
    active: true
  };
  state.members.push(record);
  return record;
}

function removeMember(state, id) {
  state.members = state.members.filter((m) => {
    return m.id !== id;
  });
}

function upsertDrone(state, data) {
  if (data.id) {
    const existing = drone(state, data.id);
    if (!existing) return null;
    Object.keys(data).forEach((k) => {
      existing[k] = data[k];
    });
    return existing;
  }
  const record = {
    id: uid('d'),
    label: data.label || data.model || t('Aircraft'),
    maker: data.maker || '',
    model: data.model || '',
    mtomKg: Number(data.mtomKg) || 0,
    droneClass: data.droneClass || 'C2',
    remoteId: data.remoteId !== false,
    status: data.status || 'available',
    note: data.note || ''
  };
  state.fleet.push(record);
  return record;
}

function removeDrone(state, id) {
  state.fleet = state.fleet.filter((d) => {
    return d.id !== id;
  });
}

function upsertHub(state, data) {
  if (data.id) {
    const existing = hub(state, data.id);
    if (!existing) return null;
    Object.keys(data).forEach((k) => {
      existing[k] = data[k];
    });
    return existing;
  }
  const record = {
    id: uid('hub'),
    name: data.name || t('Flight site'),
    address: data.address || '',
    lat: data.lat || null,
    lon: data.lon || null,
    note: data.note || ''
  };
  state.hubs.push(record);
  return record;
}

function removeHub(state, id) {
  state.hubs = state.hubs.filter((h) => {
    return h.id !== id;
  });
}

/* ── Logbook ─────────────────────────────────────────────────────── */

function recordFlight(state, slotId, flight) {
  const s = slot(state, slotId);
  if (!s) return null;
  s.flight = flight;
  s.status = 'FLOWN';
  state.logbook.unshift({
    id: uid('log'),
    slotId,
    reference: s.reference,
    flownAt: flight.flownAt || s.start,
    pilotId: s.pilotId,
    droneId: s.droneId,
    verdict: flight.verdict,
    deviations: flight.deviations || []
  });
  addLogEntry(state, slotId, {
    actor: t('Flight log'),
    action: t('Flight logged'),
    note:
      flight.verdict === 'CONFORM'
        ? t('Track matches the authorised volume.')
        : (flight.deviations || []).length + ' ' + t('deviation(s) found.')
  });
  return s;
}

export function recoveredKey() {
  return recovered;
}

export {
  KEY,
  ROLES,
  SLOT_STATUS,
  seed,
  empty,
  load,
  save,
  reset,
  member,
  drone,
  hub,
  slot,
  conflict,
  createSlot,
  updateSlot,
  removeSlot,
  setAuthorization,
  addLogEntry,
  upsertMember,
  removeMember,
  upsertDrone,
  removeDrone,
  upsertHub,
  removeHub,
  recordFlight,
  uid
};
