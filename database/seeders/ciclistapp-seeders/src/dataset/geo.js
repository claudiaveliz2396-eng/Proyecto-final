'use strict';

const R = 6371008.8; // radio medio de la Tierra (m)
const rad = (d) => (d * Math.PI) / 180;

const round = (n, d = 1) => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

/** Distancia en metros entre dos [lng, lat]. */
function haversineM([lng1, lat1], [lng2, lat2]) {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** GeoJSON Point; el orden de las coordenadas es [longitud, latitud]. */
const point = ([lng, lat]) => ({ type: 'Point', coordinates: [round(lng, 6), round(lat, 6)] });

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/**
 * `n` puntos equiespaciados (por distancia) sobre una polilínea, hasta `fraction` de su longitud.
 * Devuelve también la longitud total de la polilínea.
 */
function alongPolyline(waypoints, n, fraction = 1) {
  const seg = [];
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const d = haversineM(waypoints[i], waypoints[i + 1]);
    seg.push(d);
    total += d;
  }
  const points = [];
  for (let k = 0; k < n; k++) {
    const target = n === 1 ? 0 : total * fraction * (k / (n - 1));
    let acc = 0;
    let i = 0;
    while (i < seg.length - 1 && acc + seg[i] < target) {
      acc += seg[i];
      i++;
    }
    const t = seg[i] === 0 ? 0 : Math.min(1, (target - acc) / seg[i]);
    points.push(lerp(waypoints[i], waypoints[i + 1], t));
  }
  return { points, total };
}

/** PRNG determinista: mismos datos en cada corrida. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

module.exports = { round, haversineM, point, lerp, alongPolyline, mulberry32 };
