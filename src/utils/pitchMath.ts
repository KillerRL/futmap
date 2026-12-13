import type { TrackPoint } from './gpxParser';

export interface NormalizedPoint {
  /** Posição normalizada no eixo X do campo [0..1] (0 = Defesa, 1 = Ataque) */
  nx: number;
  /** Posição normalizada no eixo Y do campo [0..1] (0 = Topo, 1 = Base) */
  ny: number;
  /** Velocidade em km/h */
  speedKmh: number;
  /** Tempo em segundos */
  time: number;
  /** É trecho de sprint (> 18 km/h) */
  isSprint: boolean;
}

export interface MatchStats {
  distanceKm: number;
  durationMin: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  sprintCount: number;
  zones: {
    defense: number;
    midfield: number;
    attack: number;
  };
}

export interface ProcessedMatch {
  points: NormalizedPoint[];
  stats: MatchStats;
  autoAngleDeg: number;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Converte pontos GPS em coordenadas normalizadas [0..1] alinhadas ao campo
 * usando PCA (eixo principal do deslocamento) + ajuste manual do usuário.
 */
export function processMatchPoints(
  rawPoints: TrackPoint[],
  manualRotationDeg = 0,
  flipSide = false
): ProcessedMatch {
  if (rawPoints.length < 2) {
    return {
      points: [],
      stats: {
        distanceKm: 0,
        durationMin: 0,
        avgSpeedKmh: 0,
        maxSpeedKmh: 0,
        sprintCount: 0,
        zones: { defense: 33, midfield: 34, attack: 33 },
      },
      autoAngleDeg: 0,
    };
  }

  // Centro médio
  let meanLat = 0;
  let meanLon = 0;
  for (const p of rawPoints) {
    meanLat += p.lat;
    meanLon += p.lon;
  }
  meanLat /= rawPoints.length;
  meanLon /= rawPoints.length;

  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos((meanLat * Math.PI) / 180);

  // Converte para metros locais
  const local = rawPoints.map((p) => ({
    x: (p.lon - meanLon) * metersPerDegLon,
    y: (p.lat - meanLat) * metersPerDegLat,
    time: p.time,
    speed: p.speed,
  }));

  // PCA 2x2 para encontrar o eixo mais longo do campo
  let cxx = 0;
  let cyy = 0;
  let cxy = 0;
  for (const p of local) {
    cxx += p.x * p.x;
    cyy += p.y * p.y;
    cxy += p.x * p.y;
  }
  const autoAngleRad = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  const autoAngleDeg = (autoAngleRad * 180) / Math.PI;

  const totalAngleRad = -autoAngleRad + (manualRotationDeg * Math.PI) / 180;
  const cosA = Math.cos(totalAngleRad);
  const sinA = Math.sin(totalAngleRad);

  const rotated = local.map((p) => ({
    rx: p.x * cosA - p.y * sinA,
    ry: p.x * sinA + p.y * cosA,
  }));

  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const r of rotated) {
    if (r.rx < minX) minX = r.rx;
    if (r.rx > maxX) maxX = r.rx;
    if (r.ry < minY) minY = r.ry;
    if (r.ry > maxY) maxY = r.ry;
  }

  const spanX = Math.max(maxX - minX, 5);
  const spanY = Math.max(maxY - minY, 5);

  // Calcula distâncias, velocidades e sprints
  let totalDistM = 0;
  let maxSpeedKmh = 0;
  let sprintCount = 0;
  let inSprint = false;
  let sprintDuration = 0;

  let defCount = 0;
  let midCount = 0;
  let attCount = 0;

  const normalized: NormalizedPoint[] = [];

  for (let i = 0; i < rawPoints.length; i++) {
    let nx = (rotated[i].rx - minX) / spanX;
    let ny = (rotated[i].ry - minY) / spanY;

    // Margem interna de 4% para o calor não colar na borda
    nx = 0.04 + nx * 0.92;
    ny = 0.05 + ny * 0.9;

    if (flipSide) {
      nx = 1 - nx;
      ny = 1 - ny;
    }

    let speedKmh = 0;
    if (rawPoints[i].speed !== undefined) {
      speedKmh = rawPoints[i].speed! * 3.6;
    } else if (i > 0) {
      const dt = Math.max(0.5, rawPoints[i].time - rawPoints[i - 1].time);
      const d = haversineMeters(
        rawPoints[i - 1].lat,
        rawPoints[i - 1].lon,
        rawPoints[i].lat,
        rawPoints[i].lon
      );
      totalDistM += d;
      speedKmh = (d / dt) * 3.6;
      // Filtra ruído absurdo de GPS (> 38 km/h)
      if (speedKmh > 38) speedKmh = 0;
    }

    if (rawPoints[i].speed !== undefined && i > 0) {
      totalDistM += haversineMeters(
        rawPoints[i - 1].lat,
        rawPoints[i - 1].lon,
        rawPoints[i].lat,
        rawPoints[i].lon
      );
    }

    if (speedKmh > maxSpeedKmh) maxSpeedKmh = speedKmh;

    const isSprint = speedKmh >= 18;
    const dt = i > 0 ? Math.max(0.5, rawPoints[i].time - rawPoints[i - 1].time) : 1;
    if (isSprint) {
      sprintDuration += dt;
      if (!inSprint && sprintDuration >= 2) {
        sprintCount++;
        inSprint = true;
      }
    } else {
      inSprint = false;
      sprintDuration = 0;
    }

    if (nx < 0.333) defCount++;
    else if (nx < 0.666) midCount++;
    else attCount++;

    normalized.push({
      nx,
      ny,
      speedKmh,
      time: rawPoints[i].time,
      isSprint,
    });
  }

  const totalTimeSec = Math.max(
    1,
    rawPoints[rawPoints.length - 1].time - rawPoints[0].time
  );
  const distanceKm = totalDistM / 1000;
  const durationMin = Math.round(totalTimeSec / 60);
  const avgSpeedKmh = distanceKm / (totalTimeSec / 3600);
  const totalPts = Math.max(1, normalized.length);

  return {
    points: normalized,
    stats: {
      distanceKm: Number(distanceKm.toFixed(2)),
      durationMin,
      avgSpeedKmh: Number(avgSpeedKmh.toFixed(1)),
      maxSpeedKmh: Number(maxSpeedKmh.toFixed(1)),
      sprintCount,
      zones: {
        defense: Math.round((defCount / totalPts) * 100),
        midfield: Math.round((midCount / totalPts) * 100),
        attack: Math.round((attCount / totalPts) * 100),
      },
    },
    autoAngleDeg: Math.round(autoAngleDeg),
  };
}
