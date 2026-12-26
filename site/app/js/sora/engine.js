/* Sora — SORA 2.5 engine of the Luavi Operations module.

   The file submitted to the OFAC is only credible if the wizard computes
   what SORA 2.5 computes. This module holds the normative tables of the
   JARUS SORA Main Body 2.5 (JAR_doc_25, edition 2.5 of 13.05.2024) and
   the FOCA guidance material (FOCA-UAS-GM-SORA2.5, ISS 03/REV 01, in
   force since 14.12.2026):

     Table 2     intrinsic ground risk class (iGRC)
     Table 3     qualitative descriptors of population density
     Table 4     suggested grid size of the population density map
     Table 5     ground risk mitigations and their credit
     Table 6     tactical mitigation performance requirement (TMPR)
     Table 7     SAIL determination
     Tables 8-13 containment requirements
     Table 14    operational safety objectives and their robustness levels

   Pure module: no DOM, no network, so it runs under Node for the
   self-test. It states what it derives and what it cannot decide: the
   grant of an operational authorisation is the competence of the OFAC.

   Every figure carries the document identifier it comes from, so the
   authority reading the file can check it. */

import { t } from '../shared/i18n.js';

/* Stored in the draft by key, shown by label. */
const DANGEROUS_GOODS = {
  none: t('Does not apply'),
  batteries: t('Applicable — carriage of lithium batteries')
};

const REF = {
  SORA_MB: t('JARUS SORA Main Body 2.5 (JAR_doc_25, edition 2.5 of 13.05.2024)'),
  FOCA_GM: t('FOCA-UAS-GM-SORA2.5 (ISS 03/REV 01, in force since 14.12.2026)'),
  FOCA_P1: t('FOCA-UAS-APP-SORA2.5-P1 — application for operational authorisation, part 1 (eligibility)'),
  FOCA_P2: t('FOCA-UAS-APP-SORA2.5-P2 — application for operational authorisation, part 2 (full file)'),
  AMC1: t('AMC1 to Art. 11 of Implementing Regulation (EU) 2019/947, as amended by Decision ED 2025/018/R'),
  ERP: t('FOCA-UAS-GM-ERP — emergency response plan (OSO#08)'),
  OSO8: t('FOCA-UAS-GM-OSO8 — operational safety objectives'),
  ALTMOC: t('FOCA AltMOC 001-Rev01 — containment risk assessment'),
  ADS_B: t('FOCA directive on the use of ADS-B')
};

/* ─── Population density bands (Table 3) ─────────────────────────── */

const BANDS = [
  { key: 'cga', label: t('Controlled ground area'), density: t('Controlled Ground Area'), max: 0 },
  { key: 'lt5', label: t('< 5 inhab./km²'), density: '< 5', max: 5 },
  { key: 'lt50', label: t('< 50 inhab./km²'), density: '< 50', max: 50 },
  { key: 'lt500', label: t('< 500 inhab./km²'), density: '< 500', max: 500 },
  { key: 'lt5000', label: t('< 5,000 inhab./km²'), density: '< 5 000', max: 5000 },
  { key: 'lt50000', label: t('< 50,000 inhab./km²'), density: '< 50 000', max: 50000 },
  { key: 'gt50000', label: '> ' + t('50,000 inhab./km²'), density: '> 50 000', max: Infinity }
];

/* Suggested grid size of the authoritative population density map
   (Table 4), keyed by the maximum height above ground level. */
const GRID_SIZE = [
  { maxHeight: 500, grid: '> 200 × 200 m' },
  { maxHeight: 1000, grid: '> 400 × 400 m' },
  { maxHeight: 2500, grid: '> 1 000 × 1 000 m' },
  { maxHeight: 5000, grid: '> 2 000 × 2 000 m' },
  { maxHeight: 10000, grid: '> 4 000 × 4 000 m' },
  { maxHeight: 20000, grid: '> 5 000 × 5 000 m' },
  { maxHeight: 60000, grid: '> 10 000 × 10 000 m' }
];

/* ─── Table 2: intrinsic ground risk class ──────────────────────── */

/* One entry per column of Table 2. values holds the iGRC of each
   population band (cga, <5, <50, <500, <5 000, <50 000, >50 000);
   a null cell is a grey cell of the table — outside SORA. */
const IGRC_COLUMNS = [
  { dim: 1, speed: 25, label: '1 m / 25 m/s', values: [1, 2, 3, 4, 5, 6, 7] },
  { dim: 3, speed: 35, label: '3 m / 35 m/s', values: [1, 3, 4, 5, 6, 7, 8] },
  { dim: 8, speed: 75, label: '8 m / 75 m/s', values: [2, 4, 5, 6, 7, 8, null] },
  { dim: 20, speed: 120, label: '20 m / 120 m/s', values: [3, 5, 6, 7, 8, 9, null] },
  { dim: 40, speed: 200, label: '40 m / 200 m/s', values: [3, 6, 7, 8, 9, 10, null] }
];

/* ─── Table 5: ground risk mitigations ──────────────────────────── */

const GROUND_MITIGATIONS = [
  {
    key: 'M1A',
    label: t('M1(A) — Sheltering'),
    credit: { low: 1, medium: 2, high: null },
    note: t('A UAS that does not penetrate a standard dwelling obtains a one-level GRC reduction.')
  },
  {
    key: 'M1B',
    label: t('M1(B) — Operational restrictions'),
    credit: { low: null, medium: 1, high: 2 },
    note: t('Time or area limitation applied before the flight, documented as an operational limitation.')
  },
  {
    key: 'M1C',
    label: t('M1(C) — Ground observation'),
    credit: { low: 1, medium: null, high: null },
    note: t('Ground observer in charge of raising the alert and interrupting the flight.')
  },
  {
    key: 'M2',
    label: t('M2 — Reduced impact dynamics'),
    credit: { low: null, medium: 1, high: 2 },
    note: t('Parachute or impact energy reduction device.')
  }
];

/* ─── Table 6: TMPR ─────────────────────────────────────────────── */

const TMPR_BY_ARC = {
  a: { level: t('None'), robustness: t('None') },
  b: { level: 'Low', robustness: 'Low' },
  c: { level: 'Medium', robustness: 'Medium' },
  d: { level: 'High', robustness: 'High' }
};

/* ─── Table 7: SAIL determination ───────────────────────────────── */

const SAIL_TABLE = [
  { grc: 2, label: t('GRC ≤ 2'), values: ['I', 'II', 'IV', 'VI'] },
  { grc: 3, label: t('GRC 3'), values: ['II', 'II', 'IV', 'VI'] },
  { grc: 4, label: t('GRC 4'), values: ['III', 'III', 'IV', 'VI'] },
  { grc: 5, label: t('GRC 5'), values: ['IV', 'IV', 'IV', 'VI'] },
  { grc: 6, label: t('GRC 6'), values: ['V', 'V', 'V', 'VI'] },
  { grc: 7, label: t('GRC 7'), values: ['VI', 'VI', 'VI', 'VI'] }
];

/* ─── Tables 8-13: containment requirements ─────────────────────── */

/* Each table holds the operational limit packages of its columns: a
   density limit and an assembly limit, with the containment level
   required for each SAIL. A null entry is an “Out of scope” cell. */
const CONTAINMENT_TABLES = [
  {
    id: 'T8',
    table: 8,
    dim: 1,
    dimLabel: '1 m',
    speedLimit: 25,
    shelter: 'applicable',
    label: t('Table 8 — 1 m UA (< 25 m/s), sheltering applicable'),
    columns: [
      {
        density: 'No Upper Limit',
        assembly: '> 400k',
        values: { I: 'High', II: 'High', III: 'Medium', IV: 'Low', V: 'Low', VI: 'Low' }
      },
      {
        density: 'No Upper Limit',
        assembly: t('40k to 400k'),
        values: { I: 'Medium', II: 'Medium', III: 'Low', IV: 'Low', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 50 000',
        assembly: '< 40k',
        values: { I: 'Low', II: 'Low', III: 'Low', IV: 'Low', V: 'Low', VI: 'Low' }
      }
    ]
  },
  {
    id: 'T9',
    table: 9,
    dim: 3,
    dimLabel: '3 m',
    speedLimit: 35,
    shelter: 'applicable',
    label: t('Table 9 — 3 m UA (< 35 m/s), sheltering applicable'),
    columns: [
      {
        density: 'No Upper Limit',
        assembly: '> 400k',
        values: { I: null, II: null, III: null, IV: 'Medium', V: 'Low', VI: 'Low' }
      },
      {
        density: 'No Upper Limit',
        assembly: t('40k to 400k'),
        values: { I: 'High', II: 'High', III: 'Medium', IV: 'Low', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 50 000',
        assembly: '< 40k',
        values: { I: 'Medium', II: 'Medium', III: 'Low', IV: 'Low', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 5 000',
        assembly: '< 40k',
        values: { I: 'Low', II: 'Low', III: 'Low', IV: 'Low', V: 'Low', VI: 'Low' }
      }
    ]
  },
  {
    id: 'T10',
    table: 10,
    dim: 3,
    dimLabel: '3 m',
    speedLimit: 35,
    shelter: 'not',
    label: t('Table 10 — 3 m UA (< 35 m/s), sheltering not applicable'),
    columns: [
      {
        density: 'No Upper Limit',
        assembly: '> 400k',
        values: { I: null, II: null, III: null, IV: 'Medium', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 50 000',
        assembly: t('40k to 400k'),
        values: { I: 'High', II: 'High', III: 'Medium', IV: 'Low', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 5 000',
        assembly: '< 40k',
        values: { I: 'Medium', II: 'Medium', III: 'Low', IV: 'Low', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 500',
        assembly: '< 40k',
        values: { I: 'Low', II: 'Low', III: 'Low', IV: 'Low', V: 'Low', VI: 'Low' }
      }
    ]
  },
  {
    id: 'T11',
    table: 11,
    dim: 8,
    dimLabel: '8 m',
    speedLimit: 75,
    shelter: 'not',
    label: t('Table 11 — 8 m UA (< 75 m/s), sheltering not applicable'),
    columns: [
      {
        density: 'No Upper Limit',
        assembly: '> 400k',
        values: { I: null, II: null, III: null, IV: null, V: 'Medium', VI: 'Low' }
      },
      {
        density: '< 50 000',
        assembly: t('40k to 400k'),
        values: { I: null, II: null, III: null, IV: 'Medium', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 5 000',
        assembly: '< 40k',
        values: { I: 'High', II: 'High', III: 'Medium', IV: 'Low', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 500',
        assembly: '< 40k',
        values: { I: 'Medium', II: 'Medium', III: 'Low', IV: 'Low', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 50',
        assembly: '< 40k',
        values: { I: 'Low', II: 'Low', III: 'Low', IV: 'Low', V: 'Low', VI: 'Low' }
      }
    ]
  },
  {
    id: 'T12',
    table: 12,
    dim: 20,
    dimLabel: '20 m',
    speedLimit: 125,
    shelter: 'not',
    label: t('Table 12 — 20 m UA (< 125 m/s), sheltering not applicable'),
    columns: [
      {
        density: 'No Upper Limit',
        assembly: '> 400k',
        values: { I: null, II: null, III: null, IV: null, V: null, VI: 'Medium' }
      },
      {
        density: '< 50 000',
        assembly: t('40k to 400k'),
        values: { I: null, II: null, III: null, IV: null, V: 'Medium', VI: 'Low' }
      },
      {
        density: '< 5 000',
        assembly: '< 40k',
        values: { I: null, II: null, III: null, IV: 'Medium', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 500',
        assembly: '< 40k',
        values: { I: 'High', II: 'High', III: 'Medium', IV: 'Low', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 50',
        assembly: '< 40k',
        values: { I: 'Medium', II: 'Medium', III: 'Low', IV: 'Low', V: 'Low', VI: 'Low' }
      }
    ]
  },
  {
    id: 'T13',
    table: 13,
    dim: 40,
    dimLabel: '< 40 m',
    speedLimit: 200,
    shelter: 'not',
    label: t('Table 13 — < 40 m UA (< 200 m/s), sheltering not applicable'),
    columns: [
      {
        density: 'No Upper Limit',
        assembly: '> 400k',
        values: { I: null, II: null, III: null, IV: null, V: null, VI: null }
      },
      {
        density: '< 50 000',
        assembly: t('40k to 400k'),
        values: { I: null, II: null, III: null, IV: null, V: null, VI: 'Medium' }
      },
      {
        density: '< 5 000',
        assembly: '< 40k',
        values: { I: null, II: null, III: null, IV: null, V: 'Medium', VI: 'Low' }
      },
      {
        density: '< 500',
        assembly: '< 40k',
        values: { I: null, II: null, III: null, IV: 'Medium', V: 'Low', VI: 'Low' }
      },
      {
        density: '< 50',
        assembly: '< 40k',
        values: { I: 'High', II: 'High', III: 'Medium', IV: 'Low', V: 'Low', VI: 'Low' }
      }
    ]
  }
];

/* ─── Table 14: operational safety objectives ───────────────────── */

/* Robustness per SAIL: NR (not required), L (low), M (medium), H (high). */
const OSOS = [
  {
    id: 'OSO#01',
    title: t('The operator is competent and/or proven'),
    levels: ['NR', 'L', 'M', 'H', 'H', 'H'],
    deps: [t('Training organisation')]
  },
  {
    id: 'OSO#02',
    title: t('The UAS is manufactured by a competent and/or proven entity'),
    levels: ['NR', 'NR', 'L', 'M', 'H', 'H'],
    deps: [t('Designer')]
  },
  {
    id: 'OSO#03',
    title: t('The UAS is maintained by a competent and/or proven entity'),
    levels: ['L', 'L', 'M', 'M', 'H', 'H'],
    deps: [t('Crit. 1'), t('Crit. 2'), t('Crit. 1')]
  },
  {
    id: 'OSO#04',
    title: t('Essential components are designed to an Airworthiness Design Standard (ADS)'),
    levels: ['NR', 'NR', 'NR', 'L', 'M', 'H'],
    deps: [t('Designer')]
  },
  {
    id: 'OSO#05',
    title: t('The UAS is designed considering system safety and reliability'),
    levels: ['NR', 'NR', 'L', 'M', 'H', 'H'],
    deps: [t('Designer')]
  },
  {
    id: 'OSO#06',
    title: t('C3 link characteristics are appropriate for the operation'),
    levels: ['NR', 'L', 'L', 'M', 'H', 'H'],
    deps: []
  },
  {
    id: 'OSO#07',
    title: t('Conformity check of the UAS configuration'),
    levels: ['L', 'L', 'M', 'M', 'H', 'H'],
    deps: [t('Crit. 1'), t('Crit. 2'), t('Crit. 1')]
  },
  {
    id: 'OSO#08',
    title: t('Operational procedures are defined, validated and adhered to'),
    levels: ['L', 'M', 'H', 'H', 'H', 'H'],
    deps: [t('Operator'), t('Crit. 1')],
    note: t('The emergency response plan is always required (FOCA-UAS-GM-ERP).')
  },
  {
    id: 'OSO#09',
    title: t('The remote crew is trained and current'),
    levels: ['L', 'L', 'M', 'M', 'H', 'H'],
    deps: [t('Operator')]
  },
  {
    id: 'OSO#13',
    title: t('External services supporting the operation are adequate'),
    levels: ['L', 'L', 'M', 'H', 'H', 'H'],
    deps: [t('Operator')]
  },
  {
    id: 'OSO#16',
    title: t('Multi-crew coordination'),
    levels: ['L', 'L', 'M', 'M', 'H', 'H'],
    deps: [t('Crit. 1'), t('Crit. 3'), t('Crit. 2')]
  },
  {
    id: 'OSO#17',
    title: t('The remote crew is fit to operate'),
    levels: ['L', 'L', 'M', 'M', 'H', 'H'],
    deps: [t('Operator')]
  },
  {
    id: 'OSO#18',
    title: t('Automatic protection of the flight envelope from human errors'),
    levels: ['NR', 'NR', 'L', 'M', 'H', 'H'],
    deps: [t('Designer')]
  },
  {
    id: 'OSO#19',
    title: t('Safe recovery from human error'),
    levels: ['NR', 'NR', 'L', 'M', 'M', 'H'],
    deps: [t('Designer')]
  },
  {
    id: 'OSO#20',
    title: t('A human factors evaluation has been performed and the HMI found appropriate'),
    levels: ['NR', 'L', 'L', 'M', 'M', 'H'],
    deps: [t('Operator'), t('Designer')]
  },
  {
    id: 'OSO#23',
    title: t('Environmental conditions for safe operations are defined, measurable and adhered to'),
    levels: ['L', 'L', 'M', 'M', 'H', 'H'],
    deps: [t('Operator')]
  },
  {
    id: 'OSO#24',
    title: t('The UAS is designed and qualified for adverse environmental conditions'),
    levels: ['NR', 'NR', 'M', 'H', 'H', 'H'],
    deps: [t('Designer')]
  }
];

/* ─── Screening: is SORA the right procedure? ───────────────────── */

/* The first question of the FOCA admissibility check is whether SORA
   is the applicable procedure at all: the standard scenarios and the
   pre-defined risk assessments are simpler and cheaper. The wizard
   points at them when the operation could qualify, because an
   authority will ask the same question. */
/* Screening only: each entry states the headline conditions, not the full
   text. Availability in Switzerland is to be confirmed with the FOCA. */
const PROCEDURES = [
  {
    key: 'sts01',
    label: t('STS-01 — VLOS over a controlled ground area'),
    criteria: t('VLOS, controlled ground area, populated environment possible, 120 m at most, UAS marked C5.'),
    ref: t('Implementing Regulation (EU) 2019/947, Appendix 1')
  },
  {
    key: 'sts02',
    label: t('STS-02 — BVLOS with observers, controlled ground area'),
    criteria: t(
      'BVLOS with airspace observers, controlled ground area in a sparsely populated region, 2 km at most from the pilot, UAS marked C6.'
    ),
    ref: t('Implementing Regulation (EU) 2019/947, Appendix 1')
  },
  {
    key: 'pdra-s01',
    label: t('PDRA-S01 — equivalent of STS-01 without C5 marking'),
    criteria: t('VLOS over a controlled ground area.'),
    ref: t('AMC to Art. 11 of Regulation (EU) 2019/947')
  },
  {
    key: 'pdra-s02',
    label: t('PDRA-S02 — equivalent of STS-02 without C6 marking'),
    criteria: t('BVLOS with observers over a controlled ground area.'),
    ref: t('AMC to Art. 11 of Regulation (EU) 2019/947')
  },
  {
    key: 'pdra-g01',
    label: t('PDRA-G01 — BVLOS with observers, sparsely populated region'),
    criteria: t('UA of 3 m at most, uncontrolled airspace, below 150 m AGL.'),
    ref: t('AMC to Art. 11 of Regulation (EU) 2019/947')
  },
  {
    key: 'pdra-g02',
    label: t('PDRA-G02 — BVLOS in reserved airspace, sparsely populated region'),
    criteria: t('UA of 3 m at most, reserved or segregated airspace.'),
    ref: t('AMC to Art. 11 of Regulation (EU) 2019/947')
  },
  {
    key: 'pdra-g03',
    label: t('PDRA-G03 — BVLOS close to obstacles, sparsely populated region'),
    criteria: t('UA of 3 m at most, very low height near obstacles (linear inspection, agriculture).'),
    ref: t('AMC to Art. 11 of Regulation (EU) 2019/947')
  }
];

/* ─── Figures required by Step #1 (Annex I, presentation of volumes) */

const FIGURES = [
  {
    key: 'F1',
    label: t('Flight geography — plan and profile'),
    detail: t('Volume in which the operation takes place, ceiling and reference ground.')
  },
  {
    key: 'F2',
    label: t('Contingency volume'),
    detail: t('Envelope of loss of control, drift from the nominal volume.')
  },
  {
    key: 'F3',
    label: t('iGRC footprint — operational volume and ground risk buffer'),
    detail: t('Area over which the maximum population density is measured.')
  },
  {
    key: 'F4',
    label: t('Adjacent area'),
    detail: t('Sector in which a fly-away can occur, with its lateral limit.')
  },
  {
    key: 'F5',
    label: t('Restriction zones crossed'),
    detail: t('FOCA zones crossed by the volume, with the authority and contact.')
  },
  {
    key: 'F6',
    label: t('Population density measurement grid'),
    detail: t('Authorised map and grid used for the measurement.')
  }
];

/* ─── Emergency response plan (OSO#08, FOCA-UAS-GM-ERP) ────────── */

const ERP_ITEMS = [
  { key: 'holder', label: t('Emergency response plan manager'), hint: t('Who triggers and coordinates the response.') },
  { key: 'responseTime', label: t('Maximum response time'), hint: t('From the detection of the event.') },
  {
    key: 'contacts',
    label: t('Emergency contacts'),
    hint: t('112 / 144, emergency services, landowner contact.')
  },
  { key: 'firstAid', label: t('First aid means'), hint: t('Trained staff, first aid kit, access to the site.') },
  {
    key: 'assembly',
    label: t('Assembly area and emergency landing points'),
    hint: t('Fallback area where the aircraft can land without risk.')
  },
  { key: 'chain', label: t('Alert chain'), hint: t('Pilot, operator, competent authority, landowner.') },
  {
    key: 'recovery',
    label: t('Recovery of the aircraft and payload'),
    hint: t('Flight data, batteries, on-site dismantling.')
  },
  {
    key: 'dataLoss',
    label: t('Handling a loss of flight data'),
    hint: t('Retention, notification, end of flight.')
  }
];

/* ─── Airspace hazards (HAZID, required for BVLOS) ───────────────── */

const HAZARDS = [
  {
    key: 'traffic',
    label: t('Encounter with a manned aircraft'),
    effect: t('Mid-air collision.'),
    ref: t('Step #4, Figure 6')
  },
  {
    key: 'c3',
    label: t('Loss of the C3 link'),
    effect: t('Loss of control of the flight vehicle.'),
    ref: t('Step #9, OSO#18')
  },
  {
    key: 'gnss',
    label: t('GNSS failure or jamming'),
    effect: t('Degraded position estimate, drift from the volume.'),
    ref: t('Step #9, OSO#18')
  },
  {
    key: 'weather',
    label: t('Degraded weather conditions'),
    effect: t('Wind, rain, icing: flying qualities and stability.'),
    ref: t('Step #9, OSO#23')
  },
  {
    key: 'power',
    label: t('In-flight power failure'),
    effect: t('Emergency landing outside the volume.'),
    ref: t('Step #9, OSO#19')
  },
  {
    key: 'ground',
    label: t('Aircraft falling to the ground'),
    effect: t('Injury to third parties, material damage.'),
    ref: t('Step #2 and #3')
  },
  {
    key: 'flyaway',
    label: t('Fly-away into airspace not overflown'),
    effect: t('Intrusion into third-party airspace or a restricted zone.'),
    ref: t('Step #8')
  },
  {
    key: 'people',
    label: t('Presence of uninvolved people'),
    effect: t('Overflight of an assembly of people.'),
    ref: t('Step #2, Table 3')
  }
];

/* ─── Compliance and master data ─────────────────────────────────── */

/* ─── Helpers ───────────────────────────────────────────────────── */

function band(key) {
  for (let i = 0; i < BANDS.length; i++) if (BANDS[i].key === key) return BANDS[i];
  return BANDS[0];
}

function bandIndex(key) {
  for (let i = 0; i < BANDS.length; i++) if (BANDS[i].key === key) return i;
  return 0;
}

function num(v, fallback) {
  const n = Number(v);
  return isFinite(n) ? n : fallback === undefined ? 0 : fallback;
}

function grade(sail) {
  const map = { I: 0, II: 1, III: 2, IV: 3, V: 4, VI: 5 };
  return map[sail] === undefined ? -1 : map[sail];
}

function minNonNull(values) {
  let m = null;
  for (let i = 0; i < values.length; i++) {
    if (values[i] === null || values[i] === undefined) continue;
    if (m === null || values[i] < m) m = values[i];
  }
  return m;
}

/* ─── Step #2 — intrinsic ground risk class ─────────────────────── */

function igrcColumn(cd, maxSpeed) {
  for (let i = 0; i < IGRC_COLUMNS.length; i++) {
    const c = IGRC_COLUMNS[i];
    if (cd <= c.dim && maxSpeed <= c.speed) return c;
  }
  return null;
}

function computeIgrc(input) {
  const uas = input.uas || {};
  const cd = num(uas.characteristicDimension, 0);
  const speed = num(uas.maxSpeed, 0);
  const mtom = num(uas.mtomKg, 0);
  const b = band((input.ground || {}).band);
  const notes = [];
  const result = {
    band: b.key,
    bandLabel: b.label,
    value: null,
    column: null,
    floor: null,
    outOfScope: false,
    notes,
    reason: ''
  };

  if (mtom > 0 && mtom <= 0.25 && speed <= 25) {
    result.value = 1;
    result.column = t('250 g / 25 m/s rule');
    result.floor = 1;
    notes.push(
      t(
        'UAS of 250 g at most and maximum speed of 25 m/s at most: iGRC = 1 whatever the population density (note to Table 2).'
      )
    );
    return result;
  }

  const col = igrcColumn(cd, speed);
  if (!col) {
    result.outOfScope = true;
    result.reason = t(
      'Characteristic dimension above 40 m or speed above 200 m/s: outside the scope of SORA 2.5 (grey cells of Table 2; Appendices A and B of Annex F).'
    );
    return result;
  }
  result.column = col.label;
  result.floor = minNonNull(col.values);

  for (let i = 0; i < IGRC_COLUMNS.length; i++) {
    const d = IGRC_COLUMNS[i];
    if (cd <= d.dim) {
      if (d.speed < speed) {
        notes.push(
          t(
            'Table 2 column escalated: the maximum speed of the UAS exceeds the ceiling of the column matching its dimension; the next, more conservative column was retained.'
          )
        );
      }
      break;
    }
  }

  const value = col.values[bandIndex(b.key)];
  if (value === null || value === undefined) {
    result.outOfScope = true;
    result.reason = t(
      'Population density above 50,000 inhab./km² for this dimension/speed combination: grey cell of Table 2, operation outside the scope of SORA (certified category to be examined).'
    );
    return result;
  }
  result.value = value;
  return result;
}

/* ─── Step #3 — final ground risk class ─────────────────────────── */

function computeFgrc(igrc, ground) {
  const mitigations = (ground || {}).mitigations || {};
  const applied = [];
  const notes = [];
  const value = igrc.value;
  if (igrc.outOfScope || value === null) {
    return {
      value: null,
      applied,
      notes,
      outOfScope: true,
      floor: null,
      reason: t('iGRC cannot be determined: the following steps cannot be carried out.')
    };
  }
  /* Mitigations are applied in sequence. The column minimum of Table 2
     bounds the M1 family only (§4.3.4 (f)); M2 is subtracted afterwards. */
  let m1Credit = 0,
    m2Credit = 0;
  for (let i = 0; i < GROUND_MITIGATIONS.length; i++) {
    const m = GROUND_MITIGATIONS[i];
    const rob = mitigations[m.key] || 'none';
    if (rob === 'none' || !m.credit[rob]) continue;
    if (m.key === 'M1B' && mitigations.M1A === 'medium') {
      notes.push(t('M1(B) not credited: it cannot be combined with M1(A) at medium level (FOCA-UAS-GM-SORA2.5 §7.1).'));
      continue;
    }
    applied.push({ key: m.key, label: m.label, robustness: rob, credit: m.credit[rob], note: m.note });
    if (m.key === 'M2') m2Credit += m.credit[rob];
    else m1Credit += m.credit[rob];
  }
  const floor = igrc.floor;
  let afterM1 = value - m1Credit;
  if (floor !== null && afterM1 < floor) {
    afterM1 = floor;
    notes.push(
      t('M1 mitigations limited to the minimum value of the applicable column of Table 2') + ' (' + floor + ').'
    );
  }
  const finalValue = Math.max(1, afterM1 - m2Credit);
  if (finalValue > 7) {
    return {
      value: finalValue,
      applied,
      notes,
      outOfScope: true,
      floor,
      reason: t(
        'Final GRC above 7: the operation carries more risk than SORA is designed to support; certified category or new application to be examined with the authority (Step #3).'
      )
    };
  }
  return { value: finalValue, applied, notes, outOfScope: false, floor, reason: '' };
}

/* ─── Steps #4 and #5 — air risk class ──────────────────────────── */

const ARC_ORDER = ['a', 'b', 'c', 'd'];

function computeArc(input) {
  const air = input.air || {};
  const iarc = ARC_ORDER.indexOf(air.iarc) !== -1 ? air.iarc : 'c';
  const mitigations = air.mitigations || {};
  const strategic = [];
  const notes = [];
  let index = ARC_ORDER.indexOf(iarc);
  const operationType = (input.uas || {}).operationType;

  if (mitigations.vlosObserver && operationType !== 'BVLOS') {
    if (index > 1) {
      index -= 1;
      strategic.push({
        key: 'vlosObserver',
        label: t('VLOS / EVLOS operation'),
        credit: t('ARC class reduced by one level'),
        note: t(
          'The crew assesses manned aircraft activity before and during the operation; the reduction cannot go below ARC-a (Step #5).'
        )
      });
    } else {
      notes.push(t('The VLOS / EVLOS reduction cannot lead to ARC-a (§4.5.4; FOCA GM §9.1).'));
    }
  }
  if (mitigations.atcAgreement && iarc === 'd') {
    strategic.push({
      key: 'atcAgreement',
      label: t('Air traffic control agreement'),
      credit: t('Conditions the operation in ARC-d'),
      note: t(
        'In ARC-d, an additional agreement with air traffic control may be required; it must be obtained before the flight (Step #5, note 9).'
      )
    });
  }
  if (mitigations.restrictedAirspace) {
    strategic.push({
      key: 'restrictedAirspace',
      label: t('Restricted or reserved airspace'),
      credit: t('See Annex C'),
      note: t(
        'Whether the reduction applies, and by how much, is determined by Annex C; the engine does not credit it.'
      )
    });
  }
  if (iarc === 'b') {
    notes.push(
      t(
        'In Switzerland, the FOCA does not apply ARC-b directly: outside atypical airspace and aerodrome environments, the initial ARC below 150 m AGL is ARC-c. An ARC-b is demonstrated as a strategic mitigation (FOCA GM §8 and §9).'
      )
    );
  }
  if (!air.aec) {
    notes.push(
      t('The airspace encounter category (AEC, Figure 6) must be documented: it is the basis of the initial ARC.')
    );
  }
  return { iarc, rarc: ARC_ORDER[index], strategic, notes };
}

/* ─── Step #6 — TMPR ────────────────────────────────────────────── */

function computeTmpr(rarc, operationType) {
  const row = TMPR_BY_ARC[rarc] || TMPR_BY_ARC.c;
  if (operationType === 'VLOS' || operationType === 'EVLOS') {
    return {
      level: t('No TMPR requirement'),
      robustness: t('Not applicable'),
      required: false,
      note: t(
        'VLOS is an acceptable tactical mitigation for all ARC classes; a VLOS deconfliction scheme and the avoidance decision criteria must be documented. In EVLOS, the observer — pilot communication latency must remain below 15 s (Step #6).'
      )
    };
  }
  return {
    level: row.level,
    robustness: row.robustness,
    required: true,
    note: t(
      'BVLOS operation: the performance of the detect and avoid (DAA) means must match the TMPR and its level of robustness (Step #6, Annex D).'
    )
  };
}

/* ─── Step #7 — SAIL ────────────────────────────────────────────── */

function computeSail(fgrc, rarc) {
  if (fgrc === null || fgrc === undefined) {
    return {
      sail: null,
      row: '',
      column: '',
      outOfScope: true,
      reason: t('GRC cannot be determined: the SAIL cannot be set (Table 7).')
    };
  }
  for (let i = 0; i < SAIL_TABLE.length; i++) {
    const row = SAIL_TABLE[i];
    const match = row.grc === 2 ? fgrc <= 2 : fgrc === row.grc;
    if (!match) continue;
    const colIndex = ARC_ORDER.indexOf(rarc);
    return {
      sail: row.values[colIndex],
      row: row.label,
      column: 'ARC-' + rarc.toUpperCase(),
      outOfScope: false,
      reason: ''
    };
  }
  return {
    sail: null,
    row: '',
    column: '',
    outOfScope: true,
    reason: t('GRC above 7: operation in the certified category (Table 7, note 10).')
  };
}

/* ─── Step #8 — containment ──────────────────────────────────────── */

function containmentTable(cd, maxSpeed, shelterApplicable) {
  for (let i = 0; i < CONTAINMENT_TABLES.length; i++) {
    const table = CONTAINMENT_TABLES[i];
    if (cd > table.dim) continue;
    if (maxSpeed > table.speedLimit) continue;
    if (table.dim === 3 && (table.shelter === 'applicable') !== !!shelterApplicable) continue;
    return table;
  }
  return null;
}

function adjacentAreaKm(maxSpeed) {
  const km = (num(maxSpeed, 0) * 180) / 1000;
  if (km < 5) return 5;
  if (km > 35) return 35;
  return Math.round(km * 10) / 10;
}

function computeContainment(input, sail) {
  const uas = input.uas || {};
  const cd = num(uas.characteristicDimension, 0);
  const speed = num(uas.maxSpeed, 0);
  const mtom = num(uas.mtomKg, 0);
  const adjacent = (input.ground || {}).adjacent || {};
  const notes = [];

  if (mtom > 0 && mtom < 0.25) {
    return {
      level: 'Low',
      table: t('under-250 g UAS rule'),
      tableId: null,
      column: null,
      outOfScope: false,
      adjacentKm: 0,
      limits: null,
      notes,
      reason: ''
    };
  }

  const table = containmentTable(cd, speed, adjacent.shelterApplicable);
  if (!table) {
    return {
      level: null,
      table: null,
      tableId: null,
      column: null,
      outOfScope: true,
      adjacentKm: adjacentAreaKm(speed),
      limits: null,
      notes,
      reason: t(
        'No containment table applies to this combination of dimension / speed / sheltering assumption (Tables 8 to 13).'
      )
    };
  }

  const index = num(adjacent.columnIndex, 0);
  const col = table.columns[index] || table.columns[0];
  const level = sail ? col.values[sail] : null;
  const outOfScope = level === null || level === undefined;

  if (outOfScope) {
    notes.push(
      t('“Out of scope” cell of') +
        ' ' +
        table.label +
        ' : ' +
        t(
          'the operation cannot be conducted in the specific category; the volume must be moved or the SAIL level reviewed (Step #8, guidance a).'
        )
    );
  }
  const measured = num(adjacent.avgDensity, 0);
  if (measured && col.density !== 'No Upper Limit') {
    const limit = parseInt(col.density.replace(/[^0-9]/g, ''), 10);
    if (limit && measured > limit) {
      notes.push(
        t('Average density measured in the adjacent area') +
          ' (' +
          measured +
          ' ' +
          t('inhab./km²) above the retained operational limit') +
          ' (' +
          col.density +
          ').'
      );
    }
  }
  return {
    level: outOfScope ? null : level,
    table: table.label,
    tableId: table.id,
    column: col,
    outOfScope,
    adjacentKm: adjacentAreaKm(speed),
    limits: { density: col.density, assembly: col.assembly },
    notes,
    reason: outOfScope ? t('Operation outside the scope of the specific category for these operational limits.') : ''
  };
}

/* ─── Step #9 — operational safety objectives ───────────────────── */

function osoList(sail) {
  if (!sail) return [];
  const idx = grade(sail);
  if (idx < 0) return [];
  return OSOS.map((o) => {
    return {
      id: o.id,
      title: o.title,
      robustness: o.levels[idx],
      required: o.levels[idx] !== 'NR',
      deps: o.deps,
      note: o.note || ''
    };
  });
}

/* ─── Procedure screening ────────────────────────────────────────── */

/* The first question of the FOCA admissibility check is whether SORA
   is the applicable procedure at all: a standard scenario or a
   pre-defined risk assessment is simpler and cheaper. The wizard
   points at them when the operation could qualify, because the
   authority will ask the same question. */
function screenProcedure(input) {
  const uas = input.uas || {};
  const air = input.airspace || {};
  const conops = input.conops || {};
  const op = uas.operationType;
  const candidates = [];
  const excluded = [];

  const sparse = ['cga', 'lt5', 'lt50', 'lt500'].indexOf((input.ground || {}).band) !== -1;
  const small = num(uas.characteristicDimension, 0) > 0 && num(uas.characteristicDimension, 0) <= 3;
  const controlled = !!conops.controlledGroundArea;

  PROCEDURES.forEach((proc) => {
    const vlosProc = proc.key === 'sts01' || proc.key === 'pdra-s01';
    const needsControlled =
      proc.key === 'sts01' || proc.key === 'sts02' || proc.key === 'pdra-s01' || proc.key === 'pdra-s02';
    let reason = '';
    if (air.overPeople) reason = t('overflown assembly of people');
    else if (vlosProc && op !== 'VLOS') reason = t('non-VLOS operation');
    else if (!vlosProc && op !== 'BVLOS') reason = t('non-BVLOS operation');
    else if (needsControlled && !controlled) reason = t('the ground area is not controlled');
    else if (!needsControlled && !sparse) reason = t('region not sparsely populated');
    else if (!needsControlled && !small) reason = t('UA larger than 3 m or of unknown dimension');
    const status = reason ? 'excluded' : 'possible';
    const entry = { key: proc.key, label: proc.label, criteria: proc.criteria, ref: proc.ref, status, reason };
    if (status === 'possible') candidates.push(entry);
    else excluded.push(entry);
  });

  return {
    soraRequired: candidates.length === 0,
    candidates,
    excluded,
    detail:
      candidates.length === 0
        ? t('None of the standard procedures covers this operation: the SORA 2.5 assessment is the applicable route.')
        : t('A simpler procedure could be suitable') +
          ' : ' +
          candidates
            .map((c) => {
              return c.label;
            })
            .join(', ') +
          '. ' +
          t('To be confirmed with the authority before starting a full assessment.')
  };
}

/* ─── Volumes and figures (Step #1, Annex I) ─────────────────────── */

function volumes(input, res) {
  const conops = input.conops || {};
  const fg = conops.flightGeography || {};
  const cv = conops.contingency || {};
  const grb = num(conops.groundRiskBufferM, 0);
  const alt = num(fg.maxAltAgl, 0);
  const cvAlt = num(cv.altBufferM, 0);
  const figures = input.figures || {};
  return {
    flight_geography: {
      area_km2: num(fg.areaKm2, 0),
      max_height_agl_m: alt,
      min_height_agl_m: num(fg.minAltAgl, 0),
      shape: fg.shape || t('volume defined by points')
    },
    contingency_volume: {
      horizontal_m: num(cv.horizBufferM, 0),
      vertical_m: cvAlt,
      procedure: cv.procedure || ''
    },
    ground_risk_buffer_m: grb,
    operational_volume: {
      ceiling_m: alt + cvAlt,
      description: t('Flight geography and contingency volume')
    },
    igrc_footprint: {
      extent_m: grb,
      description: t('Operational volume and ground risk buffer')
    },
    adjacent_area: {
      lateral_extent_km: res.containment.adjacentKm,
      basis: t('Distance covered in 3 minutes at the maximum speed of the UAS, bounded between 5 and 35 km (Step #8).')
    },
    figures: FIGURES.map((f) => {
      const over = figures[f.key] || {};
      return {
        id: f.key,
        label: f.label,
        detail: f.detail,
        reference: over.reference || '',
        status: over.reference ? t('Attached') : t('To be attached')
      };
    })
  };
}

/* ─── Safety case (Step #10, Annex A) ────────────────────────────── */

function safetyCase(input, res) {
  const applied = res.fgrc.applied.map((m) => {
    return m.key + ' (robustesse ' + m.robustness + ', credit ' + m.credit + ')';
  });
  const mitig = applied.length ? applied.join(', ') : t('no mitigation');
  const c1 =
    t('The iGRC footprint has a maximum population density of') +
    ' ' +
    (res.igrc.bandLabel || '—') +
    ' ; ' +
    t('the applicable column of Table 2 is') +
    ' « ' +
    (res.igrc.column || '—') +
    ' », ' +
    t('which gives an iGRC class of') +
    ' ' +
    (res.igrc.value === null ? t('out of scope') : res.igrc.value) +
    '. ' +
    t('The ground mitigations applied are') +
    ' ' +
    mitig +
    ' (' +
    t('Table 5). The final ground risk class retained is GRC') +
    ' ' +
    (res.fgrc.value === null ? t('out of scope') : res.fgrc.value) +
    ', ' +
    t('compatible with the retained level of assurance and integrity, SAIL') +
    ' ' +
    (res.sail.sail || '—') +
    '.';
  const c2 =
    t('The operational volume is characterised by the encounter category') +
    ' ' +
    ((input.air || {}).aec || t('to be documented')) +
    ' (' +
    t('Figure 6). The initial ARC is ARC') +
    '-' +
    String(res.arc.iarc).toUpperCase() +
    ' ; ' +
    t('the retained strategic mitigations are') +
    ' ' +
    (res.arc.strategic.length
      ? res.arc.strategic
          .map((s) => {
            return s.label;
          })
          .join(', ')
      : t('no mitigation')) +
    '. ' +
    t('The residual ARC is ARC') +
    '-' +
    String(res.arc.rarc).toUpperCase() +
    ', ' +
    t('which corresponds to a tactical mitigation performance requirement of level') +
    ' « ' +
    res.tmpr.level +
    ' » (' +
    t('Table 6). The residual collision risk is therefore compatible with the airspace safety objective.');
  const c3 = res.containment.outOfScope
    ? t(
        'The operational limits retained in the adjacent area do not allow containment in the specific category: containment is out of scope and the operation must be reviewed.'
      )
    : t('The adjacent area extends to') +
      ' ' +
      res.containment.adjacentKm +
      ' ' +
      t('km from the operational volume (Step #8).') +
      ' ' +
      t('The operator commits to an average adjacent area density of at most') +
      ' ' +
      (res.containment.limits ? res.containment.limits.density : '—') +
      ' ' +
      t('and to assemblies of people of at most') +
      ' ' +
      (res.containment.limits ? res.containment.limits.assembly : '—') +
      ' ' +
      t('within 1 km of the operational volume. The') +
      ' ' +
      (res.containment.table || t('applicable table')) +
      ' ' +
      t('then requires a containment robustness of') +
      ' ' +
      (res.containment.level || t('out of scope')) +
      '.';

  return [
    {
      id: 'C1',
      title: t('Ground risk control'),
      claim: t(
        'The operational volume and its buffer do not present a ground risk above the retained ground risk class.'
      ),
      argument: c1,
      evidence: [
        { source: t('Table 2'), statement: t('Determination of the iGRC class and applicable column.') },
        { source: t('Table 5'), statement: t('Ground mitigations and credit applied.') },
        { source: t('Sheets F1 to F3'), statement: t('Flight geography, contingency volume and iGRC footprint.') }
      ]
    },
    {
      id: 'C2',
      title: t('Air risk control'),
      claim: t(
        'The residual risk of collision with a manned aircraft is compatible with the residual ARC and the associated TMPR.'
      ),
      argument: c2,
      evidence: [
        { source: t('Figure 6 and Annex C'), statement: t('Airspace encounter class and initial ARC.') },
        { source: t('Table 6'), statement: t('Tactical mitigation performance requirement.') },
        { source: t('Sheet F5'), statement: t('Restriction zones crossed and airspace authorisation.') }
      ]
    },
    {
      id: 'C3',
      title: t('Loss of control containment'),
      claim: t(
        'Containment prevents loss of control from extending to the adjacent area and reduces the ground risk outside the volume.'
      ),
      argument: c3,
      evidence: [
        { source: t('Tables 8 to 13'), statement: t('Operational limits and required containment robustness.') },
        { source: t('Sheet F4'), statement: t('Adjacent area and its lateral limit.') },
        { source: t('OSO#08 and emergency response plan'), statement: t('Response to an event.') }
      ]
    }
  ];
}

/* ─── Emergency response plan and airspace hazards ────────────────── */

function erpChecklist(input) {
  const erp = input.erp || {};
  const items = ERP_ITEMS.map((i) => {
    const value = erp[i.key] || '';
    return { key: i.key, label: i.label, hint: i.hint, value, status: value ? t('Provided') : t('To be filled in') };
  });
  const missing = items.filter((i) => {
    return i.status !== t('Provided');
  });
  return {
    items,
    complete: missing.length === 0,
    missing: missing.map((i) => {
      return i.label;
    }),
    ref: REF.ERP
  };
}

function hazidMatrix(input) {
  const rows = input.hazid || {};
  return HAZARDS.map((h) => {
    const row = rows[h.key] || {};
    return {
      key: h.key,
      label: h.label,
      effect: h.effect,
      ref: h.ref,
      mitigation: row.mitigation || '',
      severity: row.severity || '',
      residual: row.residual || '',
      status: row.mitigation ? t('Addressed') : t('To be addressed')
    };
  });
}

function masterDataList(input) {
  const op = input.operator || {};
  const uas = input.uas || {};
  const base = [
    {
      id: 'MDL-01',
      document: t('FOCA-UAS-APP-SORA2.5-P1 form (eligibility)'),
      owner: op.name || '',
      version: '',
      status: t('To be attached')
    },
    {
      id: 'MDL-02',
      document: t('FOCA-UAS-APP-SORA2.5-P2 form (full file)'),
      owner: op.name || '',
      version: '',
      status: t('To be attached')
    },
    {
      id: 'MDL-03',
      document: t('Description of the operation (ConOps, Step #1)'),
      owner: op.name || '',
      version: '',
      status: t('To be attached')
    },
    {
      id: 'MDL-04',
      document: t('Compliance matrix'),
      owner: op.name || '',
      version: '',
      status: t('Generated by the assistant')
    },
    {
      id: 'MDL-05',
      document: t('Emergency response plan (OSO#08)'),
      owner: op.name || '',
      version: '',
      status: t('To be attached')
    },
    {
      id: 'MDL-06',
      document: t('Airspace HAZID (BVLOS operations)'),
      owner: op.name || '',
      version: '',
      status: uas.operationType === 'BVLOS' ? t('To be attached') : t('Not applicable')
    },
    {
      id: 'MDL-07',
      document: t('Operations manual (OM structure)'),
      owner: op.name || '',
      version: '',
      status: t('To be attached')
    },
    {
      id: 'MDL-08',
      document: t('Proof of third-party liability insurance'),
      owner: (op.insurance || {}).insurer || '',
      version: (op.insurance || {}).policy || '',
      status: t('To be attached')
    },
    {
      id: 'MDL-09',
      document: t('Volume drawings (F1 to F6)'),
      owner: op.name || '',
      version: '',
      status: t('To be attached')
    }
  ];
  const over = input.mdl || {};
  return base.map((row) => {
    const o = over[row.id] || {};
    return {
      id: row.id,
      document: o.document || row.document,
      version: o.version || row.version,
      status: o.status || row.status,
      owner: o.owner !== undefined ? o.owner : row.owner,
      reference: o.reference || ''
    };
  });
}

/* ─── Evaluation ────────────────────────────────────────────────── */

function blockersOf(input, res) {
  const b = [];
  const op = input.operator || {};
  const ins = op.insurance || {};
  if (res.igrc.outOfScope)
    b.push({ code: 'IGRC-OUT', label: t('Ground risk outside SORA scope'), detail: res.igrc.reason });
  if (res.fgrc.outOfScope)
    b.push({ code: 'GRC-OUT', label: t('Final GRC outside SORA scope'), detail: res.fgrc.reason });
  if (res.sail.outOfScope) b.push({ code: 'SAIL-OUT', label: t('SAIL cannot be determined'), detail: res.sail.reason });
  if (res.containment.outOfScope)
    b.push({ code: 'CONT-OUT', label: t('Containment out of scope'), detail: res.containment.reason });
  if (!op.operatorNumber)
    b.push({
      code: 'OP-NO',
      label: t('UAS operator number missing'),
      detail: t('The operator must be registered on dLIS and hold a UAS operator number (FOCA-UAS-GM-SORA2.5 §3.2).')
    });
  if (num(ins.sumCHF, 0) < 1000000)
    b.push({
      code: 'INS-LOW',
      label: t('Insufficient insurance'),
      detail: t('A sum insured of at least CHF 1,000,000 is required for any UAS over 250 g (FOCA GM CBO §9).')
    });
  if (ins.validUntil && new Date(ins.validUntil) < new Date())
    b.push({
      code: 'INS-EXP',
      label: t('Expired insurance'),
      detail: t('The policy is no longer valid on the date of the file.')
    });
  if ((input.uas || {}).operationType === 'BVLOS' && !(input.air || {}).hazid) {
    b.push({
      code: 'HAZID',
      label: t('HAZID matrix not provided'),
      detail: t(
        'For a BVLOS operation, an airspace hazard identification matrix (HAZID) is generally expected at the eligibility stage (FOCA, §3).'
      )
    });
  }
  return b;
}

function evaluate(input) {
  const igrc = computeIgrc(input);
  const fgrc = computeFgrc(igrc, input.ground);
  const arc = computeArc(input);
  const tmpr = computeTmpr(arc.rarc, (input.uas || {}).operationType);
  const sail = computeSail(fgrc.value, arc.rarc);
  const containment = computeContainment(input, sail.sail);
  const oso = osoList(sail.sail);
  const warnings = [];
  igrc.notes.concat(fgrc.notes, arc.notes, containment.notes).forEach((n) => {
    warnings.push(n);
  });
  const blockers = blockersOf(input, { igrc, fgrc, sail, containment });
  return {
    igrc,
    fgrc,
    arc,
    tmpr,
    sail,
    containment,
    oso,
    blockers,
    warnings
  };
}

/* ─── Dossier (Step #10 — Comprehensive Safety Portfolio) ───────── */

function gridFor(maxHeightM) {
  const maxHeight = num(maxHeightM, 0) / 0.3048; // Table 4 is keyed in feet
  for (let i = 0; i < GRID_SIZE.length; i++) {
    if (maxHeight <= GRID_SIZE[i].maxHeight) return GRID_SIZE[i].grid;
  }
  return GRID_SIZE[GRID_SIZE.length - 1].grid;
}

function complianceMatrix(input, res) {
  const rows = [];
  const ev = input.evidence || {};
  function add(id, claim, source, robustness, ref) {
    const e = ev[id] || {};
    rows.push({
      id,
      claim,
      source,
      robustness: robustness || '',
      reference: ref || '',
      evidence: e.evidence || '',
      owner: e.owner || '',
      declared: !!e.declared,
      status: e.evidence ? t('Provided') : e.declared ? t('Self-declared') : t('To provide')
    });
  }
  add(
    'R-IGRC',
    t('iGRC — intrinsic ground risk class'),
    t('Table 2'),
    res.igrc.value === null ? '' : 'iGRC ' + res.igrc.value,
    REF.SORA_MB + ', ' + t('Table 2')
  );
  res.fgrc.applied.forEach((m) => {
    add(
      'R-' + m.key,
      t('Ground mitigation') + ' ' + m.key + ' (' + m.robustness + ')',
      t('Table 5'),
      t('credit') + ' ' + m.credit,
      REF.SORA_MB + ', ' + t('Table 5')
    );
  });
  add(
    'R-GRC',
    t('Final GRC'),
    t('Table 5'),
    res.fgrc.value === null ? '' : 'GRC ' + res.fgrc.value,
    REF.SORA_MB + ', ' + t('Table 5')
  );
  add(
    'R-ARC',
    t('Initial ARC'),
    t('Figure 6 / Annex C'),
    'ARC-' + String(res.arc.iarc).toUpperCase(),
    REF.SORA_MB + ', ' + t('Step #4')
  );
  add(
    'R-RARC',
    t('Residual ARC'),
    t('Step #5'),
    'ARC-' + String(res.arc.rarc).toUpperCase(),
    REF.SORA_MB + ', ' + t('Step #5')
  );
  add('R-TMPR', 'TMPR', t('Table 6'), res.tmpr.level, REF.SORA_MB + ', ' + t('Table 6'));
  add('R-SAIL', 'SAIL', t('Table 7'), res.sail.sail || '', REF.SORA_MB + ', ' + t('Table 7'));
  add(
    'R-CONT',
    t('Containment requirements'),
    t('Tables 8-13'),
    res.containment.level || t('Out of scope'),
    REF.SORA_MB + ', ' + t('Tables 8 to 13')
  );
  res.oso.forEach((o) => {
    if (o.required) add(o.id, o.id + ' — ' + o.title, t('Table 14'), o.robustness, REF.SORA_MB + ', ' + t('Table 14'));
  });
  return rows;
}

function dossier(input, res, meta) {
  const m = meta || {};
  const op = input.operator || {};
  const uas = input.uas || {};
  const conops = input.conops || {};
  const ins = op.insurance || {};
  const screen = screenProcedure(input);
  const vol = volumes(input, res);
  const claims = safetyCase(input, res);
  const erp = erpChecklist(input);
  const hazards = hazidMatrix(input);
  const mdl = masterDataList(input);
  const matrix = complianceMatrix(input, res);

  return {
    meta: {
      title: t('Operational authorisation file — specific category (SORA 2.5)'),
      generated: m.generated || new Date().toISOString(),
      tool: t('Luavi Operations — SORA 2.5 wizard'),
      slot: m.slot || null,
      references: [REF.SORA_MB, REF.FOCA_GM, REF.FOCA_P1, REF.FOCA_P2, REF.AMC1, REF.ERP, REF.OSO8, REF.ALTMOC]
    },
    admissibility: {
      procedure_screening: screen,
      operator_name: op.name || '',
      operator_registration_number: op.operatorNumber || '',
      uid_number: op.uid || '',
      insurance: {
        insurer: ins.insurer || '',
        policy: ins.policy || '',
        sum_chf: num(ins.sumCHF, 0),
        valid_until: ins.validUntil || ''
      },
      operational_point_of_contact: op.contact || {},
      billing_address: op.billingAddress || '',
      consulting_company: op.consultant || '',
      checks: [
        {
          id: 'A1',
          label: t('SORA is the applicable procedure (neither STS nor PDRA)'),
          status: screen.soraRequired ? t('Confirmed') : t('To be confirmed'),
          detail: screen.detail
        },
        {
          id: 'A2',
          label: t('Operator registered on dLIS, UAS operator number'),
          status: op.operatorNumber ? t('Provided') : t('Missing')
        },
        {
          id: 'A3',
          label: t('Valid third-party liability insurance ≥ CHF 1,000,000'),
          status:
            num(ins.sumCHF, 0) >= 1000000 && ins.validUntil && new Date(ins.validUntil) >= new Date()
              ? t('Provided')
              : t('Missing')
        },
        {
          id: 'A4',
          label: t('HAZID matrix (BVLOS operation)'),
          status:
            uas.operationType === 'BVLOS'
              ? ((input.hazid || {})['traffic'] || {}).mitigation
                ? t('Provided')
                : t('Missing')
              : t('Not applicable')
        },
        { id: 'A5', label: t('Emergency response plan (OSO#08)'), status: erp.complete ? t('Provided') : t('Missing') },
        {
          id: 'A6',
          label: t('Compliance matrix filled in'),
          status: matrix.every((r) => {
            return r.status !== t('To provide');
          })
            ? t('Provided')
            : t('Missing')
        }
      ]
    },
    operator_and_uas: {
      design_organization: uas.designer || '',
      model: uas.model || '',
      maximum_characteristic_dimension_m: num(uas.characteristicDimension, 0),
      maximum_speed_m_s: num(uas.maxSpeed, 0),
      mtom_kg: num(uas.mtomKg, 0),
      design_verification_report_or_type_certificate: uas.dvrOrTc || '',
      dangerous_goods: DANGEROUS_GOODS[uas.dg] || DANGEROUS_GOODS.none,
      mode_of_operation: uas.operationType || ''
    },
    conops: {
      requested_authorisation: conops.authType || '',
      description: conops.description || '',
      operations_manual_structure: conops.omStructure || '',
      controlled_ground_area: !!conops.controlledGroundArea,
      airspace_characterisation: input.airspace || {},
      population_density_map_grid: gridFor(num((conops.flightGeography || {}).maxAltAgl, 0))
    },
    volumes: vol,
    ground_risk: {
      step2_intrinsic_ground_risk: {
        population_density_band: res.igrc.bandLabel,
        table2_column: res.igrc.column,
        igrc: res.igrc.value,
        out_of_scope: res.igrc.outOfScope,
        notes: res.igrc.notes
      },
      step3_final_ground_risk: {
        mitigations: res.fgrc.applied.map((m) => {
          return { key: m.key, label: m.label, level_of_robustness: m.robustness, credit: m.credit };
        }),
        fgrc: res.fgrc.value,
        out_of_scope: res.fgrc.outOfScope,
        notes: res.fgrc.notes
      }
    },
    air_risk: {
      step4_initial_air_risk: {
        initial_arc: 'ARC-' + String(res.arc.iarc).toUpperCase(),
        airspace_encounter_class: (input.air || {}).aec || '',
        strategic_mitigations: res.arc.strategic.map((s) => {
          return { key: s.key, label: s.label, credit: s.credit };
        }),
        residual_arc: 'ARC-' + String(res.arc.rarc).toUpperCase(),
        notes: res.arc.notes
      },
      step6_tactical_mitigation: {
        tmpr: res.tmpr.level,
        tmpr_level_of_robustness: res.tmpr.robustness,
        required: res.tmpr.required,
        note: res.tmpr.note
      }
    },
    sail: {
      sail: res.sail.sail,
      determined_from: res.sail.row + ' × ' + res.sail.column,
      out_of_scope: res.sail.outOfScope
    },
    containment: {
      operational_limits: res.containment.limits,
      table: res.containment.table,
      required_robustness: res.containment.level,
      adjacent_area_lateral_extent_km: res.containment.adjacentKm,
      out_of_scope: res.containment.outOfScope,
      notes: res.containment.notes
    },
    safety_objectives: res.oso.map((o) => {
      const rec = (input.oso || {})[o.id] || {};
      return {
        id: o.id,
        objective: o.title,
        robustness: o.robustness,
        required: o.required,
        dependencies: o.deps,
        note: o.note,
        evidence: rec.evidence || '',
        declared: !!rec.declared
      };
    }),
    safety_portfolio: {
      safety_claims: claims,
      derived_requirements: [
        'GRC ' + (res.fgrc.value === null ? '—' : res.fgrc.value),
        t('Residual ARC ARC') + '-' + String(res.arc.rarc).toUpperCase(),
        'TMPR ' + res.tmpr.level,
        'SAIL ' + (res.sail.sail || '—'),
        t('Containment') + ' ' + (res.containment.level || t('out of scope')),
        res.oso.filter((o) => {
          return o.required;
        }).length +
          ' ' +
          t('operational safety objectives to be demonstrated')
      ],
      emergency_response_plan: erp,
      airspace_hazards: hazards,
      compliance_matrix: matrix,
      master_data_list: mdl
    },
    blockers: res.blockers,
    warnings: res.warnings,
    notice: t(
      'This file prepares the application for operational authorisation in the specific category within the meaning of Implementing Regulation (EU) 2019/947 Art. 11 and of the SORA 2.5 method. It is not an authorisation: the decision rests with the Federal Office of Civil Aviation.'
    )
  };
}

/* ─── Blank input ───────────────────────────────────────────────── */

function defaults() {
  return {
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
    airspace: {
      overPeople: false,
      controlledAirspace: false,
      urban: false,
      adjacentUrban: false
    },
    ground: {
      band: 'lt50',
      mitigations: { M1A: 'none', M1B: 'none', M1C: 'none', M2: 'none' },
      adjacent: { avgDensity: 0, assemblies: '<40k', columnIndex: 0, shelterApplicable: false }
    },
    air: {
      iarc: 'c',
      aec: '',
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

/* ─── Public interface ─────────────────────────────────────────── */

export {
  DANGEROUS_GOODS,
  REF,
  BANDS,
  GRID_SIZE,
  IGRC_COLUMNS,
  GROUND_MITIGATIONS,
  TMPR_BY_ARC,
  SAIL_TABLE,
  CONTAINMENT_TABLES,
  OSOS,
  ARC_ORDER,
  defaults,
  evaluate,
  dossier,
  band,
  containmentTable,
  adjacentAreaKm,
  osoList,
  computeArc,
  computeFgrc,
  PROCEDURES,
  FIGURES,
  ERP_ITEMS,
  HAZARDS,
  screenProcedure,
  volumes,
  safetyCase,
  erpChecklist,
  hazidMatrix,
  masterDataList
};
