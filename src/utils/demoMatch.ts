import type { TrackPoint } from './gpxParser';

/**
 * Gera uma partida demo realista (~60 min, campo society 50x30m)
 * simulando um meia-atacante que atua mais pelo meio e lado direito,
 * com alguns retornos defensivos e arrancadas (sprints).
 */
export function generateDemoMatch(): TrackPoint[] {
  const baseLat = -23.55052;
  const baseLon = -46.633308;
  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos((baseLat * Math.PI) / 180);

  // Rotaciona o campo em ~28 graus no mapa real para testar o auto-alinhamento PCA
  const fieldAngle = (28 * Math.PI) / 180;
  const cosA = Math.cos(fieldAngle);
  const sinA = Math.sin(fieldAngle);

  const points: TrackPoint[] = [];
  const totalSeconds = 3600; // 60 min
  let x = 25; // metros (0..50)
  let y = 15; // metros (0..30)

  // Âncoras táticas (meia-atacante / ponta direita)
  const zones = [
    { cx: 34, cy: 19, weight: 0.38 }, // ataque direito
    { cx: 26, cy: 15, weight: 0.32 }, // meio-campo central
    { cx: 39, cy: 12, weight: 0.18 }, // entrada da área
    { cx: 14, cy: 16, weight: 0.12 }, // recomposição defensiva
  ];

  let target = zones[0];
  let sprintTimer = 0;

  // Gerador pseudo-aleatório determinístico para consistência visual
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let t = 0; t <= totalSeconds; t += 2) {
    if (t % 24 === 0) {
      const r = rand();
      let acc = 0;
      for (const z of zones) {
        acc += z.weight;
        if (r <= acc) {
          target = z;
          break;
        }
      }
      if (rand() < 0.22) {
        sprintTimer = 4; // 8 segundos de sprint
      }
    }

    const dx = target.cx - x + (rand() - 0.5) * 8;
    const dy = target.cy - y + (rand() - 0.5) * 7;
    const dist = Math.hypot(dx, dy) || 1;

    const maxStep = sprintTimer > 0 ? 11.5 : 4.2; // ~20.7 km/h no sprint (2s)
    if (sprintTimer > 0) sprintTimer--;

    const step = Math.min(dist, maxStep * (0.6 + rand() * 0.4));
    x = Math.max(1, Math.min(49, x + (dx / dist) * step));
    y = Math.max(1, Math.min(29, y + (dy / dist) * step));

    // Converte (x, y) do campo para mundo real rotacionado
    const rx = (x - 25) * cosA - (y - 15) * sinA;
    const ry = (x - 25) * sinA + (y - 15) * cosA;

    points.push({
      lat: baseLat + ry / metersPerDegLat,
      lon: baseLon + rx / metersPerDegLon,
      time: t,
      hr: Math.round(138 + (sprintTimer > 0 ? 32 : rand() * 22)),
    });
  }

  return points;
}
