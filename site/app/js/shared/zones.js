/* Airspace zones — shared by the planner (planner.js) and the flight simulator
   (simulator.js), so both read the same layers and apply the same rules.

   A UAS zone is a volume, not a footprint: swisstopo exposes a lower and an
   upper limit (metres, AGL or AMSL). A CTR, for instance, only restricts the
   airspace from 120 m AGL; below that the drone may fly without authorisation.
   A missing limit means "no bound" (ground / unlimited). Layers without any
   vertical attribute (aerodromes, bird reserves, parks…) cover the whole
   column. */
const IDENTIFY_URL = 'https://api3.geo.admin.ch/rest/services/all/MapServer/identify';

/* Cesium heights are above the WGS84 ellipsoid; AMSL limits are above the
   geoid. Over Switzerland the geoid lies roughly 46–53 m above the
   ellipsoid — a single mean value (±3 m) is enough for zone limits that are
   rounded to whole metres or tens of metres. */
const GEOID_UNDULATION = 49;

/* Layer IDs verified against the live geo.admin.ch MapServer catalogue.
   Only layers exposing a queryable GeoTable can be read through identify —
   the ICAO chart and the national-park layer are raster-only (HTTP 400) and
   are replaced by their queryable vector equivalents. */
const LAYERS = [
  {
    id: 'ch.bazl.einschraenkungen-drohnen',
    label: 'Drone restriction',
    severity: 'danger',
    name: ['zone_name_en', 'zone_name_de', 'zone_name_fr', 'zone_name_it']
  },
  { id: 'ch.bazl.flugplaetze-heliports', label: 'Aerodrome / Heliport', severity: 'danger', name: ['name', 'icao'] },
  {
    id: 'ch.bazl.sachplan-infrastruktur-luftfahrt_kraft',
    label: 'Aviation infrastructure',
    severity: 'warn',
    name: ['facname_de', 'facname_fr', 'facname_it']
  },
  { id: 'ch.bafu.bundesinventare-vogelreservate', label: 'Bird reserve', severity: 'warn', name: ['name', 'key_name'] },
  {
    id: 'ch.bafu.schutzgebiete-paerke_nationaler_bedeutung_perimeter',
    label: 'Protected park',
    severity: 'danger',
    name: ['name', 'label']
  },
  { id: 'ch.bafu.schutzgebiete-aulav_uebrige', label: 'Protected area', severity: 'warn', name: ['key_name', 'name'] }
];

function attrs(f) {
  return (f && (f.attributes || f.properties)) || {};
}

/* swisstopo stores the feature id in "label" for most layers, so it must
   never be used as a display name — the real names live in layer-specific
   fields. */
function extractName(f, layer) {
  const a = attrs(f);
  const fields = (layer && layer.name) || ['zone_name_en', 'name', 'icao'];
  for (let i = 0; i < fields.length; i++) {
    const v = a[fields[i]];
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
  }
  return 'Unknown zone';
}

function limit(v) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = parseFloat(v);
  return isFinite(n) ? n : null;
}

/* Vertical extent of a zone: numeric limits (null = unbounded) and their
   reference ('AGL' by default). */
function band(a) {
  return {
    lower: limit(a.air_vol_lower_limit),
    upper: limit(a.air_vol_upper_limit),
    lowerRef: String(a.air_vol_lower_vref || 'AGL').toUpperCase(),
    upperRef: String(a.air_vol_upper_vref || 'AGL').toUpperCase()
  };
}

/* Human-readable vertical extent, e.g. "From 120 m AGL". */
function bandLabel(a) {
  const b = band(a);
  if (b.lower === null && b.upper === null) return null;
  if (b.lower !== null && b.upper !== null) return 'Volume ' + b.lower + '–' + b.upper + ' m ' + b.lowerRef;
  if (b.lower !== null) return 'From ' + b.lower + ' m ' + b.lowerRef;
  return 'Up to ' + b.upper + ' m ' + b.upperRef;
}

/* Exact test for a drone at a known height: does the zone volume contain it?
   `aglM` is the height above the terrain, `amslM` the height above sea
   level. A limit in an unknown reference counts as met (conservative). */
function appliesAt(a, aglM, amslM) {
  const b = band(a);
  function value(ref) {
    return ref === 'AMSL' ? amslM : ref === 'AGL' ? aglM : null;
  }
  if (b.lower !== null) {
    const v = value(b.lowerRef);
    if (v !== null && v < b.lower) return false;
  }
  if (b.upper !== null) {
    const w = value(b.upperRef);
    if (w !== null && w > b.upper) return false;
  }
  return true;
}

/* Planning test: can a flight whose ceiling is `ceilingAglM` metres above
   the ground ever reach the zone? Only an AGL lower limit above the ceiling
   rules it out — the ground elevation is unknown here, so an AMSL limit
   stays applicable (conservative). */
function reachableUpTo(a, ceilingAglM) {
  const b = band(a);
  return !(b.lower !== null && b.lowerRef === 'AGL' && b.lower > ceilingAglM);
}

/* Classification shown to the pilot. `rank` orders the alerts: when several
   zones overlap, the most severe one wins. */
function tag(a, severity) {
  const rid = a.zone_restriction_id || '';
  if (rid.indexOf('MTOM_ALL') !== -1) return { label: 'NO FLY', cls: '', rank: 3, alert: 'NO FLY' };
  if (rid.indexOf('MTOM_FROM') !== -1)
    return { label: 'AUTH REQ', cls: 'tag-warn', rank: 2, alert: 'AUTHORISATION REQUIRED' };
  if (rid.indexOf('CTR') !== -1)
    return { label: 'CTR', cls: 'tag-warn', rank: 2, alert: 'CTR · AUTHORISATION REQUIRED' };
  return severity === 'danger'
    ? { label: 'NO FLY', cls: '', rank: 3, alert: 'NO FLY' }
    : { label: 'CAUTION', cls: 'tag-warn', rank: 1, alert: 'CAUTION' };
}

/* The FOCA layer stores several contact fields as arrays (one entry per
   authority, occasionally more than one). Read the first usable entry
   instead of joining the array. */
function firstOf(v) {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      if (v[i] !== null && v[i] !== undefined && String(v[i]).trim() !== '') return String(v[i]).trim();
    }
    return '';
  }
  return String(v).trim();
}

/* Which authority grants the authorisation for a zone (null if none listed). */
function authContact(a) {
  const name = firstOf(a.auth_name_en) || firstOf(a.auth_name_de) || firstOf(a.auth_name_fr);
  const service = firstOf(a.auth_service_en) || firstOf(a.auth_service_de) || firstOf(a.auth_service_fr);
  const email = firstOf(a.auth_email);
  const phone = firstOf(a.auth_phone);
  const url = firstOf(a.auth_url_en) || firstOf(a.auth_url_de) || firstOf(a.auth_url_fr);
  if (!name && !email && !phone && !url) return null;
  return { name: name || 'Competent authority', service, email, phone, url };
}

/* Statutory notice period published with the zone, as an ISO-8601
   duration ("P10DT00H" = 10 days). It is the lead time the competent
   authority expects before the flight. */
function noticePeriod(a) {
  const raw = firstOf(a.auth_intervalbefore);
  if (!raw) return { raw: '', days: null };
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(raw);
  if (!m) return { raw, days: null };
  const d = parseInt(m[1] || '0', 10);
  const h = parseInt(m[2] || '0', 10);
  return { raw, days: Math.ceil(d + h / 24) };
}

/* One identify call. `geometry` is an Esri geometry JSON string of type
   `geomType`; `extent` is [minX, minY, maxX, maxY] in WGS84. */
function identify(layer, geomType, geometry, extent, returnGeometry) {
  const url =
    IDENTIFY_URL +
    '?geometry=' +
    encodeURIComponent(geometry) +
    '&geometryType=' +
    geomType +
    '&geometryFormat=geojson' +
    '&imageDisplay=500,500,96' +
    '&mapExtent=' +
    encodeURIComponent(extent.join(',')) +
    '&tolerance=5' +
    '&layers=all:' +
    layer.id +
    '&sr=4326&returnGeometry=' +
    (returnGeometry ? 'true' : 'false') +
    '&lang=en';
  return fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then((j) => {
      return j.results || [];
    });
}

/* Do the Swiss airspace layers cover the route at all? They only exist for
   Switzerland and Liechtenstein: elsewhere "no zone found" means "no data",
   not "free". Checks up to 10 points of the route against the national
   boundary layer. Resolves to 'full', 'partial', 'none' or 'unknown'
   (boundary layer unreachable). */
const LAND_LAYER = { id: 'ch.swisstopo.swissboundaries3d-land-flaeche.fill' };
function coverage(coords) {
  const pts = [],
    step = Math.max(1, Math.ceil(coords.length / 10));
  for (let i = 0; i < coords.length; i += step) pts.push(coords[i]);
  pts.push(coords[coords.length - 1]);
  return Promise.all(
    pts.map((p) => {
      const g = JSON.stringify({ x: p[0], y: p[1], spatialReference: { wkid: 4326 } });
      return identify(
        LAND_LAYER,
        'esriGeometryPoint',
        g,
        [p[0] - 0.01, p[1] - 0.01, p[0] + 0.01, p[1] + 0.01],
        false
      ).then(
        (r) => {
          return r.length > 0;
        },
        () => {
          return null;
        }
      );
    })
  ).then((res) => {
    const known = res.filter((v) => {
      return v !== null;
    });
    if (!known.length) return 'unknown';
    const inside = known.filter(Boolean).length;
    return inside === known.length ? 'full' : inside === 0 ? 'none' : 'partial';
  });
}

export {
  LAYERS,
  coverage,
  GEOID_UNDULATION,
  attrs,
  extractName,
  band,
  bandLabel,
  appliesAt,
  reachableUpTo,
  tag,
  authContact,
  noticePeriod,
  identify
};
