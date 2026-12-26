export const CONFIG = {
  // Cesium ion token — still required for the world terrain and OSM buildings.
  cesiumToken:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiJiN2VhNzNhMy0wM2UzLTQ1NTEtYmJiYS01ZTY4ZDY2YzE1NjAiLCJpZCI6MjYwOTE3LCJpYXQiOjE3MzM2NjYzMzJ9.nwIAEl5iIRdDDsdpP3Qgyjfs4xBy_D9LjespdiFW1sU',
  // Drone model generated in-house (see scripts/build-drone-glb.mjs) — served
  // with the app, so the simulator no longer depends on a Cesium ion asset.
  droneModel: 'models/drone.glb'
};
