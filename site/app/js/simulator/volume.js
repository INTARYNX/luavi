import * as Zones from '../shared/zones.js';

let map = null;
let volumeLayer = null;
let fd = null;

window.addEventListener('load', () => {
  if (window.parent !== window) {
    window.parent.postMessage({ type: 'previewReady' }, '*');
  }
});

window.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'flightData') {
    fd = e.data.payload;
    initPreview();
  }
});

function initPreview() {
  document.getElementById('waiting').style.display = 'none';
  document.getElementById('infoBox').style.display = 'block';
  document.getElementById('legend').classList.add('show');

  populateInfo();

  const c = fd.centroid;
  map = new maptalks.Map('map', {
    center: new maptalks.Coordinate(c[0], c[1]),
    zoom: 16,
    seamlessZoom: true,
    pitch: 55,
    bearing: 30,
    maxCacheSize: 2048,
    hitDetect: false,
    attribution: { content: '<a href="https://maptalks.org">maptalks</a>' },
    baseLayer: new maptalks.TileLayer('satellite', {
      urlTemplate: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: '&copy; Esri'
    })
  });

  drawVolume();
  fitView();
  loadNearbyZones();
}

function populateInfo() {
  document.getElementById('ibAlt').textContent = fd.maxAltitude + ' m';
  document.getElementById('ibCont').textContent = fd.contingencyBuffer + ' m';
  document.getElementById('ibGr').textContent = fd.groundRiskBuffer + ' m';

  if (fd.contingencyBuffer > 0) document.getElementById('lgCont').style.display = 'flex';
  if (fd.groundRiskBuffer > 0) document.getElementById('lgGr').style.display = 'flex';

  // Area/length info
  try {
    let areaStr;
    if (fd.shape === 'Line') {
      const line = turf.lineString(fd.coordinates);
      const len = turf.length(line, { units: 'meters' });
      areaStr = Math.round(len) + ' m';
    } else {
      const poly = turf.polygon([fd.coordinates]);
      const area = turf.area(poly);
      areaStr = area > 10000 ? (area / 10000).toFixed(2) + ' ha' : Math.round(area) + ' m²';
    }
    document.getElementById('ibArea').textContent = areaStr;
  } catch (e) {
    document.getElementById('ibArea').textContent = '—';
  }
}

function getAreaPolygonCoords() {
  if (fd.shape === 'Line') {
    const buf = turf.buffer(turf.lineString(fd.coordinates), 5, { units: 'meters' });
    return buf ? buf.geometry.coordinates : null;
  }
  return [fd.coordinates];
}

function addExtrudedPolygon(layer, geom, height, material) {
  if (geom.type === 'MultiPolygon') {
    geom.coordinates.forEach((polyCoords) => {
      const f = { type: 'Feature', geometry: { type: 'Polygon', coordinates: polyCoords }, properties: {} };
      layer.addMesh(layer.toExtrudePolygon(f, { height }, material));
    });
  } else {
    const f = { type: 'Feature', geometry: geom, properties: {} };
    layer.addMesh(layer.toExtrudePolygon(f, { height }, material));
  }
}

function drawVolume() {
  const areaCoords = getAreaPolygonCoords();
  if (!areaCoords) return;

  const alt = fd.maxAltitude;
  const cb = fd.contingencyBuffer;
  const grb = fd.groundRiskBuffer;
  let contGeom = null,
    grGeom = null;

  try {
    const base = turf.polygon(areaCoords);
    if (cb > 0) {
      const outer = turf.buffer(base, cb, { units: 'meters' });
      const diff = turf.difference(turf.featureCollection([outer, base]));
      if (diff) contGeom = diff.geometry;
    }
    if (grb > 0) {
      const outerGR = turf.buffer(base, cb + grb, { units: 'meters' });
      const innerGR = cb > 0 ? turf.buffer(base, cb, { units: 'meters' }) : base;
      const diff2 = turf.difference(turf.featureCollection([outerGR, innerGR]));
      if (diff2) grGeom = diff2.geometry;
    }
  } catch (e) {}

  volumeLayer = new maptalks.ThreeLayer('volume', { identifyCountOnEvent: 0 });
  volumeLayer.prepareToDraw = function (gl, scene) {
    const light = new THREE.DirectionalLight(0xffffff, 0.8);
    light.position.set(-5, -10, 15).normalize();
    scene.add(light);
    scene.add(new THREE.AmbientLight('#fff', 0.6));

    // Flight zone — extruded volume showing max altitude
    const matFlight = new THREE.MeshLambertMaterial({
      color: '#a8c8e0',
      transparent: true,
      opacity: 0.55
    });
    addExtrudedPolygon(volumeLayer, { type: 'Polygon', coordinates: areaCoords }, alt, matFlight);

    if (cb > 0 && contGeom) {
      const matCont = new THREE.MeshLambertMaterial({
        color: '#e8a04a',
        transparent: true,
        opacity: 0.5
      });
      addExtrudedPolygon(volumeLayer, contGeom, 0, matCont);
    }
    if (grb > 0 && grGeom) {
      const matGR = new THREE.MeshLambertMaterial({
        color: '#e8694a',
        transparent: true,
        opacity: 0.5
      });
      addExtrudedPolygon(volumeLayer, grGeom, 0, matGR);
    }
  };
  map.addLayer(volumeLayer);
}

function fitView() {
  // Fit the camera to the full footprint including buffers
  try {
    const areaCoords = getAreaPolygonCoords();
    const base = turf.polygon(areaCoords);
    const pad = (fd.contingencyBuffer || 0) + (fd.groundRiskBuffer || 0) + 50;
    const fullExtent = turf.buffer(base, pad, { units: 'meters' });
    const bbox = turf.bbox(fullExtent);
    const extent = new maptalks.Extent(bbox[0], bbox[1], bbox[2], bbox[3]);
    setTimeout(() => {
      try {
        map.fitExtent(extent, -0.5);
      } catch (e) {}
    }, 400);
  } catch (e) {}
}

/* ─── Nearby zones (informational) ────────────── */
function loadNearbyZones() {
  const coords = fd.coordinates;
  const bbox = bboxOf(coords);
  const padM = Math.max((fd.groundRiskBuffer || 0) * 3, 200);
  const padDeg = padM / 111320;
  const bb = [bbox[0] - padDeg, bbox[1] - padDeg, bbox[2] + padDeg, bbox[3] + padDeg];

  const ZONE_LAYERS = Zones.LAYERS;

  const geomStr = JSON.stringify({
    rings: [
      [
        [bb[0], bb[1]],
        [bb[2], bb[1]],
        [bb[2], bb[3]],
        [bb[0], bb[3]],
        [bb[0], bb[1]]
      ]
    ],
    spatialReference: { wkid: 4326 }
  });

  Promise.all(
    ZONE_LAYERS.map((l) => {
      return Zones.identify(l, 'esriGeometryPolygon', geomStr, bb, false)
        .then((features) => {
          return {
            layer: l,
            error: null,
            features: features.map((f) => {
              f.__layer = l;
              return f;
            })
          };
        })
        .catch((e) => {
          return { layer: l, error: e.message, features: [] };
        });
    })
  ).then((results) => {
    const all = [];
    const failed = [];
    results.forEach((r) => {
      if (r.error) {
        failed.push(r);
        return;
      }
      r.features.forEach((f) => {
        all.push(f);
      });
    });
    const seen = {},
      deduped = [];
    all.forEach((f) => {
      const n = Zones.extractName(f, f.__layer);
      const k = (f.layerBodId || '') + '::' + n;
      if (!seen[k]) {
        seen[k] = true;
        f.__name = n;
        deduped.push(f);
      }
    });
    renderNearbyZones(deduped, failed);
  });
}

function renderNearbyZones(features, failed) {
  failed = failed || [];
  const box = document.getElementById('ibZones');
  const list = document.getElementById('ibZonesList');
  box.style.display = 'block';
  // Zones that start above the flight ceiling are listed last and dimmed.
  const ceiling = Number(fd.maxAltitude) || 120;
  function reach(f) {
    return Zones.reachableUpTo(Zones.attrs(f), ceiling);
  }
  features = features.filter(reach).concat(
    features.filter((f) => {
      return !reach(f);
    })
  );
  let html = features
    .slice(0, 5)
    .map((f) => {
      const band = Zones.bandLabel(Zones.attrs(f));
      const above = !reach(f);
      return (
        '<div class="ib-zone"' +
        (above ? ' style="opacity:.55"' : '') +
        '><strong>' +
        (above ? '–' : '⚠') +
        '</strong>' +
        escape(f.__name) +
        ' <span style="color:#a8c8e0;font-size:10px;">(' +
        escape(f.__layer.label) +
        (band ? ' · ' + escape(band) : '') +
        (above ? ' · above your ceiling' : '') +
        ')</span></div>'
      );
    })
    .join('');
  if (features.length > 5) {
    html += '<div class="ib-zone" style="color:#a8c8e0;font-size:10px;">+ ' + (features.length - 5) + ' more</div>';
  }
  if (failed.length) {
    html +=
      '<div class="ib-zone" style="color:#e8a04a;font-size:10px;">⚠ ' +
      failed.length +
      ' of ' +
      Zones.LAYERS.length +
      ' layers unreachable — list incomplete</div>';
  }
  list.innerHTML = html;
}

function bboxOf(coords) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  coords.forEach((p) => {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  });
  return [minX, minY, maxX, maxY];
}

function escape(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
