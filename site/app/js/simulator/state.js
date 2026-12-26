/* State of the simulator that more than one of its modules writes. */

export const sim = {
  flightStart: null,
  totalFlightSeconds: 0,
  hudInterval: null,
  droneEntity: null,
  positionProperty: null,
  orientationProperty: null,
  pathLineEntities: [], // glow, core, dashed — widths adapt to zoom
  flightModelResult: null, // FlightModel.simulate output: profile, energy, wind, RTH margin
  flightSamples: null, // { t, lon, lat, agl, amsl, d } per route point — feeds the pre-flight report
  flightReportData: null,
  zoneFailed: [],
  zoneCoverage: 'full', // 'full' | 'partial' | 'none' | 'unknown' — are the Swiss layers valid here?            // layers that could not be read
  zoneEntities: [], // 3D volumes of the nearby zones
  flightProfile: null, // { seconds[], meters[] } — distance flown at each sample
  nearbyZones: [], // pre-fetched zones around the flight area
  flightBBox: null, // [minX, minY, maxX, maxY] for mini-map projection
  lastAlertText: '',
  FREE: null, // free-flight state (see "Area free flight" section)
  freeWallPrimitive: null, // translucent geofence curtain (scene primitive)
  FLY_HINT_DONE: false,
  miniCtx: null,
  miniPath: [],
  miniLastLon: null,
  miniLastLat: null,
  miniLastHdgRad: 0,
  miniZone: null, // free flight: mission geofence ring
  miniCentroid: null, // free flight: home pad
  miniPad: 0.0008 // degrees of padding around flightBBox
};
