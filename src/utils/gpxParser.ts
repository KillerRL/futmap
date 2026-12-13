export interface TrackPoint {
  lat: number;
  lon: number;
  /** Timestamp em segundos desde o início da partida */
  time: number;
  /** Velocidade instantânea em m/s (opcional, calculada se ausente) */
  speed?: number;
  /** Frequência cardíaca em bpm (opcional) */
  hr?: number;
}

export function parseGpx(xmlText: string): TrackPoint[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const trkpts = Array.from(doc.querySelectorAll('trkpt'));

  if (trkpts.length === 0) {
    throw new Error('Nenhum ponto GPS (<trkpt>) encontrado no arquivo GPX.');
  }

  let firstTimeMs: number | null = null;
  const points: TrackPoint[] = [];

  for (let i = 0; i < trkpts.length; i++) {
    const pt = trkpts[i];
    const lat = parseFloat(pt.getAttribute('lat') || '');
    const lon = parseFloat(pt.getAttribute('lon') || '');
    if (Number.isNaN(lat) || Number.isNaN(lon)) continue;

    const timeEl = pt.querySelector('time');
    let timeSec = i;
    if (timeEl?.textContent) {
      const ms = Date.parse(timeEl.textContent);
      if (!Number.isNaN(ms)) {
        if (firstTimeMs === null) firstTimeMs = ms;
        timeSec = Math.max(0, (ms - firstTimeMs) / 1000);
      }
    }

    const hrEl = pt.querySelector('hr, gpxtpx\\:hr, ns3\\:hr');
    const hr = hrEl?.textContent ? parseInt(hrEl.textContent, 10) : undefined;

    points.push({
      lat,
      lon,
      time: timeSec,
      hr: hr && !Number.isNaN(hr) ? hr : undefined,
    });
  }

  if (points.length < 2) {
    throw new Error('O arquivo GPX precisa ter pelo menos 2 pontos válidos.');
  }

  return points;
}
