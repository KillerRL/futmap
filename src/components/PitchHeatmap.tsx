import { useEffect, useRef } from 'react';
import type { MatchStats, NormalizedPoint } from '../utils/pitchMath';

export interface PitchHeatmapProps {
  points: NormalizedPoint[];
  stats: MatchStats;
  showHeatmap: boolean;
  showTrack: boolean;
  showSprints: boolean;
  intensity: number; // 0.3 .. 1.5
  radius: number; // 12 .. 42
  onExportReady?: (exportFn: () => void) => void;
}

function buildHeatmapPalette(): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0.0, 'rgba(0, 0, 255, 0)');
  grad.addColorStop(0.18, 'rgba(37, 99, 235, 0.45)');
  grad.addColorStop(0.4, 'rgba(16, 185, 129, 0.72)');
  grad.addColorStop(0.65, 'rgba(250, 204, 21, 0.88)');
  grad.addColorStop(0.88, 'rgba(249, 115, 22, 0.95)');
  grad.addColorStop(1.0, 'rgba(239, 68, 68, 1)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 1);
  return ctx.getImageData(0, 0, 256, 1).data;
}

function drawPitch(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const padX = w * 0.045;
  const padY = h * 0.065;
  const pw = w - padX * 2;
  const ph = h - padY * 2;

  // Fundo externo
  ctx.fillStyle = '#0c1f17';
  ctx.fillRect(0, 0, w, h);

  // Listras do gramado
  const stripes = 10;
  const stripeW = pw / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#14452b' : '#174f31';
    ctx.fillRect(padX + i * stripeW, padY, stripeW + 1, ph);
  }

  // Linhas brancas
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.lineWidth = Math.max(1.8, w * 0.003);

  // Borda externa
  ctx.strokeRect(padX, padY, pw, ph);

  // Linha do meio-campo
  const midX = padX + pw / 2;
  const midY = padY + ph / 2;
  ctx.beginPath();
  ctx.moveTo(midX, padY);
  ctx.lineTo(midX, padY + ph);
  ctx.stroke();

  // Círculo central
  ctx.beginPath();
  ctx.arc(midX, midY, ph * 0.16, 0, Math.PI * 2);
  ctx.stroke();

  // Ponto central
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(midX, midY, Math.max(2.5, w * 0.005), 0, Math.PI * 2);
  ctx.fill();

  // Grandes áreas
  const boxW = pw * 0.145;
  const boxH = ph * 0.56;
  const boxY = midY - boxH / 2;
  ctx.strokeRect(padX, boxY, boxW, boxH);
  ctx.strokeRect(padX + pw - boxW, boxY, boxW, boxH);

  // Pequenas áreas
  const smallW = pw * 0.055;
  const smallH = ph * 0.28;
  const smallY = midY - smallH / 2;
  ctx.strokeRect(padX, smallY, smallW, smallH);
  ctx.strokeRect(padX + pw - smallW, smallY, smallW, smallH);

  // Gols
  const goalW = padX * 0.45;
  const goalH = ph * 0.16;
  const goalY = midY - goalH / 2;
  ctx.strokeRect(padX - goalW, goalY, goalW, goalH);
  ctx.strokeRect(padX + pw, goalY, goalW, goalH);

  // Marcas de pênalti
  ctx.beginPath();
  ctx.arc(padX + pw * 0.105, midY, Math.max(2, w * 0.004), 0, Math.PI * 2);
  ctx.arc(padX + pw * 0.895, midY, Math.max(2, w * 0.004), 0, Math.PI * 2);
  ctx.fill();

  // Labels discretos de Defesa / Ataque
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.font = `600 ${Math.round(h * 0.032)}px system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText('DEFESA', padX + 6, padY - 8);
  ctx.textAlign = 'right';
  ctx.fillText('ATAQUE ➔', padX + pw - 6, padY - 8);

  return { padX, padY, pw, ph };
}

export function PitchHeatmap({
  points,
  stats,
  showHeatmap,
  showTrack,
  showSprints,
  intensity,
  radius,
  onExportReady,
}: PitchHeatmapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const width = 900;
    const height = 560;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { padX, padY, pw, ph } = drawPitch(ctx, width, height);

    if (points.length === 0) return;

    // 1. Mapa de calor
    if (showHeatmap) {
      const heatCanvas = document.createElement('canvas');
      heatCanvas.width = width;
      heatCanvas.height = height;
      const hCtx = heatCanvas.getContext('2d')!;

      const r = radius;
      const alpha = Math.min(0.28, 0.075 * intensity);

      for (let i = 0; i < points.length; i++) {
        const px = padX + points[i].nx * pw;
        const py = padY + points[i].ny * ph;
        const grad = hCtx.createRadialGradient(px, py, 0, px, py, r);
        grad.addColorStop(0, `rgba(0, 0, 0, ${alpha})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        hCtx.fillStyle = grad;
        hCtx.beginPath();
        hCtx.arc(px, py, r, 0, Math.PI * 2);
        hCtx.fill();
      }

      const img = hCtx.getImageData(0, 0, width, height);
      const data = img.data;
      const palette = buildHeatmapPalette();

      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a > 0) {
          const idx = Math.min(255, a) * 4;
          data[i] = palette[idx];
          data[i + 1] = palette[idx + 1];
          data[i + 2] = palette[idx + 2];
          data[i + 3] = Math.round(palette[idx + 3] * 0.9);
        }
      }
      hCtx.putImageData(img, 0, 0);
      ctx.drawImage(heatCanvas, 0, 0);
    }

    // 2. Linha do trajeto
    if (showTrack) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < points.length; i++) {
        const px = padX + points[i].nx * pw;
        const py = padY + points[i].ny * ph;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 3. Sprints (> 18 km/h)
    if (showSprints) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      for (let i = 1; i < points.length; i++) {
        if (points[i].isSprint) {
          const x1 = padX + points[i - 1].nx * pw;
          const y1 = padY + points[i - 1].ny * ph;
          const x2 = padX + points[i].nx * pw;
          const y2 = padY + points[i].ny * ph;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (onExportReady) {
      onExportReady(() => {
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = width;
        exportCanvas.height = height + 72;
        const eCtx = exportCanvas.getContext('2d')!;

        eCtx.drawImage(canvas, 0, 0);
        eCtx.fillStyle = '#0b1320';
        eCtx.fillRect(0, height, width, 72);

        eCtx.fillStyle = '#f8fafc';
        eCtx.font = 'bold 20px system-ui, sans-serif';
        eCtx.fillText(
          `Distância: ${stats.distanceKm} km   •   Duração: ${stats.durationMin} min   •   Vel. Máx: ${stats.maxSpeedKmh} km/h   •   Sprints: ${stats.sprintCount}`,
          24,
          height + 42
        );

        const link = document.createElement('a');
        link.download = `futmap-calor-${Date.now()}.png`;
        link.href = exportCanvas.toDataURL('image/png');
        link.click();
      });
    }
  }, [points, stats, showHeatmap, showTrack, showSprints, intensity, radius, onExportReady]);

  return (
    <div className="pitch-wrapper">
      <canvas ref={canvasRef} className="pitch-canvas" />
    </div>
  );
}
