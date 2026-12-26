/* What leaves the application: report, authorisation request, KML, GeoJSON,
   calendar file, checklist and weather. Everything is built in the browser.
   The builders at the top are pure so they can be tested under Node. */

import * as I18n from '../shared/i18n.js';
import * as Zones from '../shared/zones.js';

const RULES_VERSION = '2026.12';

function xml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* layers: [{ name, ring|line: [[lon,lat],…], height }] */
function geojson(layers) {
  return {
    type: 'FeatureCollection',
    features: layers.map((l) => {
      return {
        type: 'Feature',
        properties: { name: l.name, maxHeightAglM: l.height },
        geometry: l.ring ? { type: 'Polygon', coordinates: [l.ring] } : { type: 'LineString', coordinates: l.line }
      };
    })
  };
}

function kml(title, layers) {
  const marks = layers
    .map((l) => {
      const coords = (l.ring || l.line)
        .map((c) => {
          return c[0] + ',' + c[1] + ',' + (l.height || 0);
        })
        .join(' ');
      const alt = '<altitudeMode>relativeToGround</altitudeMode>';
      const geom = l.ring
        ? '<Polygon>' +
          alt +
          '<outerBoundaryIs><LinearRing><coordinates>' +
          coords +
          '</coordinates></LinearRing></outerBoundaryIs></Polygon>'
        : '<LineString>' + alt + '<coordinates>' + coords + '</coordinates></LineString>';
      return '<Placemark><name>' + xml(l.name) + '</name>' + geom + '</Placemark>';
    })
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' +
    xml(title) +
    '</name>' +
    marks +
    '</Document></kml>\n'
  );
}

/* events: [{ uid, title, start: Date|ISO, end?, description }] */
function ics(events, now) {
  function stamp(d) {
    return new Date(d)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
  }
  function esc(s) {
    return String(s || '')
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/([,;])/g, '\\$1');
  }
  /* RFC 5545: lines longer than 75 octets are folded. */
  function fold(line) {
    let out = '',
      n = 0;
    Array.from(line).forEach((ch) => {
      const size = encodeURIComponent(ch).replace(/%../g, 'x').length;
      if (n + size > 74) {
        out += '\r\n ';
        n = 1;
      }
      out += ch;
      n += size;
    });
    return out;
  }
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//INTARYNX//Luavi//FR', 'CALSCALE:GREGORIAN'];
  events.forEach((e) => {
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + e.uid + '@luavi',
      'DTSTAMP:' + stamp(now || new Date()),
      'DTSTART:' + stamp(e.start),
      'DTEND:' + stamp(e.end || new Date(new Date(e.start).getTime() + 30 * 60000)),
      'SUMMARY:' + esc(e.title),
      'DESCRIPTION:' + esc(e.description),
      'END:VEVENT'
    );
  });
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/* The request is written in French or German (the authority's working
   languages), English otherwise. */
function requestText(mission, zoneName, lang) {
  const c = mission.centroid || (mission.coordinates && mission.coordinates[0]) || [0, 0];
  const pos = (+c[1]).toFixed(5) + ' N, ' + (+c[0]).toFixed(5) + ' E';
  const t = (key) => I18n.t(key, { zone: zoneName }, lang);
  return {
    subject: t('req.subject'),
    body: [
      t('req.intro'),
      '',
      t('req.position') + ' : ' + pos,
      t('req.height') + ' : ' + mission.maxAltitude + ' m AGL',
      t('req.class') + ' : ' + mission.droneClass,
      t('req.mode') + ' : ' + (mission.bvlos ? 'BVLOS' : 'VLOS'),
      '',
      t('req.fill'),
      '',
      t('req.regards')
    ].join('\n')
  };
}

/* ─── Browser side ──────────────────────────────────────────────── */

function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
  }, 1000);
}

function dialog(html) {
  const d = document.createElement('dialog');
  d.className = 'sheet';
  d.innerHTML =
    html + '<menu><button type="button" class="btn-secondary" data-close>' + I18n.t('b.close') + '</button></menu>';
  d.querySelector('[data-close]').onclick = function () {
    d.close();
  };
  d.addEventListener('close', () => {
    d.remove();
  });
  document.body.appendChild(d);
  d.showModal();
  return d;
}

/* Flight geography, contingency and ground-risk volumes of a mission. */
function volumesOf(m) {
  const line = m.shape === 'Line';
  const base = line ? turf.lineString(m.coordinates) : turf.polygon([m.coordinates]);
  const h = m.maxAltitude;
  const out = [
    line
      ? { name: 'Flight geography', line: m.coordinates, height: h }
      : { name: 'Flight geography', ring: m.coordinates, height: h }
  ];
  [
    ['Contingency volume', m.contingencyBuffer],
    ['Ground risk buffer', m.contingencyBuffer + m.groundRiskBuffer]
  ].forEach((v) => {
    if (!v[1]) return;
    const b = turf.buffer(base, v[1], { units: 'meters' });
    if (b && b.geometry.type === 'Polygon') out.push({ name: v[0], ring: b.geometry.coordinates[0], height: h });
  });
  return out;
}

/* A plain vector sketch: it prints identically everywhere, unlike tiles. */
function sketch(layers) {
  let pts = [];
  layers.forEach((l) => {
    pts = pts.concat(l.ring || l.line);
  });
  const xs = pts.map((p) => {
      return p[0];
    }),
    ys = pts.map((p) => {
      return p[1];
    });
  const minX = Math.min.apply(null, xs),
    maxX = Math.max.apply(null, xs);
  const minY = Math.min.apply(null, ys),
    maxY = Math.max.apply(null, ys);
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const scale = 300 / Math.max((maxX - minX) * k, maxY - minY, 1e-9);
  const w = (maxX - minX) * k * scale + 20,
    h = (maxY - minY) * scale + 20;
  const colors = ['#2c4a6e', '#e8a04a', '#e8694a'];
  const shapes = layers
    .map((l, i) => {
      const d = (l.ring || l.line)
        .map((p) => {
          return ((p[0] - minX) * k * scale + 10).toFixed(1) + ',' + ((maxY - p[1]) * scale + 10).toFixed(1);
        })
        .join(' ');
      return (
        '<' +
        (l.ring ? 'polygon' : 'polyline') +
        ' points="' +
        d +
        '" fill="none" stroke="' +
        colors[i] +
        '" stroke-width="' +
        (i ? 1.5 : 2.5) +
        '"' +
        (i ? ' stroke-dasharray="5 4"' : '') +
        '/>'
      );
    })
    .reverse()
    .join('');
  const metres = (300 / scale) * 111320;
  return (
    '<figure><svg viewBox="0 0 ' +
    w.toFixed(0) +
    ' ' +
    h.toFixed(0) +
    '" width="' +
    w.toFixed(0) +
    '" role="img">' +
    shapes +
    '</svg>' +
    '<figcaption>' +
    layers
      .map((l, i) => {
        return '<span style="color:' + colors[i] + '">■</span> ' + xml(l.name);
      })
      .join(' · ') +
    ' · 300 px ≈ ' +
    Math.round(metres) +
    ' m · N ↑</figcaption></figure>'
  );
}

/* The report repeats what the screen shows, with sources and time. */
function report(m) {
  const w = window.open('', '_blank');
  if (!w) {
    alert(I18n.t('del.popup'));
    return;
  }
  const pick = function (id) {
    const el = document.getElementById(id);
    return el ? el.innerHTML.replace(/<button[\s\S]*?<\/button>/g, '') : '';
  };
  const when = new Date().toLocaleString(I18n.lang + '-CH');
  w.document.write(
    '<!doctype html><html lang="' +
      I18n.lang +
      '"><head><meta charset="utf-8"><title>Luavi — ' +
      xml(I18n.t('del.report')) +
      '</title><style>' +
      'body{font:13px/1.5 Inter,system-ui,sans-serif;color:#1d2733;margin:32px;max-width:720px}' +
      'h1{font-size:20px;margin:0}h2{font-size:14px;margin:22px 0 8px;border-bottom:1px solid #ccd;padding-bottom:4px}' +
      '.demo{border:2px solid #c0392b;color:#c0392b;padding:8px 12px;font-weight:700;margin:14px 0}' +
      '.verdict{border:1px solid #99a;padding:10px 12px}.verdict strong,.verdict span,.verdict small{display:block}' +
      '.zone-item{border-left:3px solid #e8a04a;padding:4px 10px;margin:8px 0;break-inside:avoid}.zt{font-weight:700}.zone-tag{font-size:11px;margin-left:8px}' +
      '.compl-item{display:flex;gap:8px}.compl-icon{width:14px;font-weight:700}' +
      'svg{max-width:100%;height:auto;border:1px solid #dde}figcaption,.meta{font-size:11px;color:#5d6b7a}' +
      'table{border-collapse:collapse}td{padding:2px 16px 2px 0}@media print{body{margin:0}}' +
      '</style></head><body><h1>Luavi — ' +
      xml(I18n.t('del.report')) +
      '</h1>' +
      '<p class="meta">' +
      xml(when) +
      ' · rules ' +
      RULES_VERSION +
      '</p>' +
      '<div class="demo">' +
      xml(I18n.t('app.demo')) +
      '</div>' +
      '<div class="verdict">' +
      pick('verdict') +
      '</div>' +
      '<h2>' +
      xml(I18n.t('sec.mission')) +
      '</h2><table>' +
      [
        [I18n.t('f.droneClass'), m.droneClass],
        [I18n.t('f.maxAlt'), m.maxAltitude + ' m AGL'],
        [I18n.t('f.sight'), m.bvlos ? 'BVLOS' : 'VLOS'],
        [I18n.t('f.contBuf'), m.contingencyBuffer + ' m'],
        [I18n.t('f.grndBuf'), m.groundRiskBuffer + ' m'],
        [I18n.t('ap.area'), document.getElementById('apArea').textContent],
        ['WGS84', (+m.centroid[1]).toFixed(5) + ', ' + (+m.centroid[0]).toFixed(5)]
      ]
        .map((r) => {
          return '<tr><td>' + xml(r[0]) + '</td><td><b>' + xml(r[1]) + '</b></td></tr>';
        })
        .join('') +
      '</table>' +
      sketch(volumesOf(m)) +
      '<h2>' +
      xml(I18n.t('ap.airspace')) +
      '</h2>' +
      pick('zoneList') +
      '<h2>' +
      xml(I18n.t('ap.checks')) +
      '</h2>' +
      pick('complianceList') +
      '<p class="meta">swisstopo / FOCA (ch.bazl.einschraenkungen-drohnen) · (EU) 2019/947. ' +
      xml(I18n.t('ap.footer')) +
      '</p>' +
      '</body></html>'
  );
  w.document.close();
  w.focus();
  setTimeout(() => {
    w.print();
  }, 250);
}

function draftRequest(m, feature) {
  const name = Zones.extractName(feature, feature.__layer);
  const auth = Zones.authContact(Zones.attrs(feature)) || {};
  const lang = I18n.lang;
  const req = requestText(m, name, lang);
  const d = dialog(
    '<h2>' +
      xml(I18n.t('z.request')) +
      '</h2>' +
      '<p>' +
      xml(auth.name || '') +
      (auth.email ? ' · ' + xml(auth.email) : '') +
      '</p>' +
      '<textarea rows="16" aria-label="' +
      xml(req.subject) +
      '">' +
      xml(req.body) +
      '</textarea>'
  );
  const mail = document.createElement('button');
  mail.type = 'button';
  mail.className = 'btn-primary';
  mail.textContent = 'E-mail';
  d.querySelector('menu').appendChild(mail);
  mail.onclick = function () {
    window.location.href =
      'mailto:' +
      encodeURIComponent(auth.email || '').replace(/%40/g, '@') +
      '?subject=' +
      encodeURIComponent(req.subject) +
      '&body=' +
      encodeURIComponent(d.querySelector('textarea').value);
  };
}

const CHECKLIST_SIZE = 9;

function checklist() {
  dialog(
    '<h2>' +
      xml(I18n.t('del.check')) +
      '</h2>' +
      Array.from({ length: CHECKLIST_SIZE }, (_, i) => I18n.t('check.' + (i + 1)))
        .map((x) => {
          return '<label class="chk"><input type="checkbox"/> ' + xml(x) + '</label>';
        })
        .join('')
  );
}

function weather(m, onWind) {
  const box = document.getElementById('weatherBox');
  const c = m.centroid;
  box.hidden = false;
  box.textContent = '…';
  fetch(
    'https://api.open-meteo.com/v1/forecast?latitude=' +
      (+c[1]).toFixed(2) +
      '&longitude=' +
      (+c[0]).toFixed(2) +
      '&current=wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,temperature_2m&wind_speed_unit=ms'
  )
    .then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then((j) => {
      const x = j.current;
      box.innerHTML =
        '<b>' +
        x.wind_speed_10m +
        ' m/s</b> (max ' +
        x.wind_gusts_10m +
        ') · ' +
        x.wind_direction_10m +
        '° · ' +
        x.precipitation +
        ' mm · ' +
        x.temperature_2m +
        ' °C <small>10 m, ' +
        xml(x.time) +
        ' UTC · Open-Meteo</small>';
      onWind(x.wind_speed_10m, x.wind_direction_10m);
    })
    .catch((e) => {
      box.textContent = 'Open-Meteo: ' + e.message;
    });
}

function run(act, m, onWind) {
  if (!m) return;
  if (act === 'report') report(m);
  else if (act === 'checklist') checklist();
  else if (act === 'weather') weather(m, onWind);
  else if (act === 'kml')
    download('luavi_mission.kml', kml('Luavi', volumesOf(m)), 'application/vnd.google-earth.kml+xml');
  else if (act === 'geojson')
    download('luavi_mission.geojson', JSON.stringify(geojson(volumesOf(m)), null, 2), 'application/geo+json');
}

export { RULES_VERSION, geojson, kml, ics, requestText, download, dialog, draftRequest, run };
