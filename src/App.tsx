import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PitchHeatmap } from './components/PitchHeatmap';
import { generateDemoMatch } from './utils/demoMatch';
import { parseGpx, type TrackPoint } from './utils/gpxParser';
import { processMatchPoints } from './utils/pitchMath';
import {
  clearStravaConfig,
  exchangeStravaCode,
  fetchStravaActivities,
  fetchStravaActivityTrack,
  getStravaAuthUrl,
  loadStravaConfig,
  saveStravaConfig,
  type StravaActivity,
  type StravaConfig,
} from './utils/stravaApi';

export function App() {
  const [rawPoints, setRawPoints] = useState<TrackPoint[]>(() => generateDemoMatch());
  const [matchTitle, setMatchTitle] = useState('Partida Demo (Society)');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Controles visuais
  const [rotationDeg, setRotationDeg] = useState(0);
  const [flipSide, setFlipSide] = useState(false);
  const [intensity, setIntensity] = useState(0.95);
  const [radius, setRadius] = useState(24);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showTrack, setShowTrack] = useState(false);
  const [showSprints, setShowSprints] = useState(true);

  // Strava
  const [stravaPanelOpen, setStravaPanelOpen] = useState(false);
  const [stravaConfig, setStravaConfig] = useState<StravaConfig | null>(() => loadStravaConfig());
  const [clientIdInput, setClientIdInput] = useState(() => loadStravaConfig()?.clientId ?? '');
  const [clientSecretInput, setClientSecretInput] = useState(
    () => loadStravaConfig()?.clientSecret ?? ''
  );
  const [activities, setActivities] = useState<StravaActivity[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const exportPngRef = useRef<(() => void) | null>(null);

  const handleExportReady = useCallback((fn: () => void) => {
    exportPngRef.current = fn;
  }, []);

  // Processa pontos GPS -> coordenadas no campo + estatísticas
  const processed = useMemo(
    () => processMatchPoints(rawPoints, rotationDeg, flipSide),
    [rawPoints, rotationDeg, flipSide]
  );

  // Trata retorno OAuth2 do Strava (?code=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (!code) return;

    const saved = loadStravaConfig();
    if (!saved?.clientId || !saved?.clientSecret) return;

    setLoading(true);
    exchangeStravaCode(saved.clientId, saved.clientSecret, code)
      .then((cfg) => {
        setStravaConfig(cfg);
        setStravaPanelOpen(true);
        window.history.replaceState({}, document.title, window.location.pathname);
        if (cfg.accessToken) {
          return fetchStravaActivities(cfg.accessToken).then(setActivities);
        }
      })
      .catch((err: unknown) => {
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao conectar com o Strava.');
      })
      .finally(() => setLoading(false));
  }, []);

  const handleConnectStrava = () => {
    setErrorMsg(null);
    if (!clientIdInput.trim() || !clientSecretInput.trim()) {
      setErrorMsg('Preencha o Client ID e Client Secret do seu app no Strava.');
      return;
    }
    const cfg: StravaConfig = {
      clientId: clientIdInput.trim(),
      clientSecret: clientSecretInput.trim(),
    };
    saveStravaConfig(cfg);
    setStravaConfig(cfg);
    window.location.href = getStravaAuthUrl(cfg.clientId);
  };

  const handleLoadActivities = async () => {
    if (!stravaConfig?.accessToken) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const list = await fetchStravaActivities(stravaConfig.accessToken);
      setActivities(list);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao buscar atividades.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectActivity = async (act: StravaActivity) => {
    if (!stravaConfig?.accessToken) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const pts = await fetchStravaActivityTrack(stravaConfig.accessToken, act.id);
      setRawPoints(pts);
      setMatchTitle(act.name);
      setRotationDeg(0);
      setStravaPanelOpen(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar GPS da atividade.');
    } finally {
      setLoading(false);
    }
  };

  const handleGpxUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const text = await file.text();
      const pts = parseGpx(text);
      setRawPoints(pts);
      setMatchTitle(file.name.replace(/\.gpx$/i, ''));
      setRotationDeg(0);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao ler arquivo GPX.');
    } finally {
      e.target.value = '';
    }
  };

  const handleLoadDemo = () => {
    setErrorMsg(null);
    setRawPoints(generateDemoMatch());
    setMatchTitle('Partida Demo (Society)');
    setRotationDeg(0);
    setFlipSide(false);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-dot" />
          <div>
            <h1>FutMap</h1>
            <p>Mapa de Calor Tático</p>
          </div>
        </div>

        <div className="source-actions">
          <button
            className="btn btn-strava"
            onClick={() => setStravaPanelOpen((v) => !v)}
            disabled={loading}
          >
            Strava
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
          >
            Importar GPX
          </button>
          <button className="btn btn-ghost" onClick={handleLoadDemo} disabled={loading}>
            Demo
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".gpx,application/gpx+xml"
            hidden
            onChange={handleGpxUpload}
          />
        </div>
      </header>

      {errorMsg && (
        <div className="alert-error" role="alert">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)}>✕</button>
        </div>
      )}

      {stravaPanelOpen && (
        <section className="strava-panel">
          <div className="panel-header">
            <h2>Conectar ao Strava</h2>
            <button className="btn-close" onClick={() => setStravaPanelOpen(false)}>
              ✕
            </button>
          </div>

          {!stravaConfig?.accessToken ? (
            <div className="strava-setup">
              <p className="hint">
                Crie um app gratuito em <strong>strava.com/settings/api</strong> (Callback Domain:{' '}
                <code>{window.location.hostname}</code>) e cole as chaves abaixo:
              </p>
              <div className="input-grid">
                <input
                  type="text"
                  placeholder="Client ID"
                  value={clientIdInput}
                  onChange={(e) => setClientIdInput(e.target.value)}
                />
                <input
                  type="password"
                  placeholder="Client Secret"
                  value={clientSecretInput}
                  onChange={(e) => setClientSecretInput(e.target.value)}
                />
              </div>
              <button className="btn btn-strava" onClick={handleConnectStrava} disabled={loading}>
                Autorizar no Strava
              </button>
            </div>
          ) : (
            <div className="strava-connected">
              <div className="connected-bar">
                <span className="status-ok">● Strava conectado</span>
                <div className="connected-actions">
                  <button className="btn btn-secondary" onClick={handleLoadActivities} disabled={loading}>
                    {loading ? 'Buscando...' : 'Atualizar atividades'}
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={() => {
                      clearStravaConfig();
                      setStravaConfig(null);
                      setActivities([]);
                    }}
                  >
                    Desconectar
                  </button>
                </div>
              </div>

              {activities.length > 0 && (
                <ul className="activity-list">
                  {activities.map((act) => (
                    <li key={act.id}>
                      <button onClick={() => handleSelectActivity(act)}>
                        <div>
                          <strong>{act.name}</strong>
                          <span>
                            {new Date(act.start_date_local).toLocaleDateString('pt-BR')} •{' '}
                            {(act.distance / 1000).toFixed(2)} km •{' '}
                            {Math.round(act.moving_time / 60)} min
                          </span>
                        </div>
                        <span className="badge">{act.sport_type}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      <main className="main-content">
        <div className="match-header">
          <h2>{matchTitle}</h2>
          <button
            className="btn btn-primary"
            onClick={() => exportPngRef.current?.()}
          >
            Baixar PNG (WhatsApp)
          </button>
        </div>

        <PitchHeatmap
          points={processed.points}
          stats={processed.stats}
          showHeatmap={showHeatmap}
          showTrack={showTrack}
          showSprints={showSprints}
          intensity={intensity}
          radius={radius}
          onExportReady={handleExportReady}
        />

        <section className="stats-grid">
          <div className="stat-card">
            <span>Distância</span>
            <strong>{processed.stats.distanceKm} km</strong>
          </div>
          <div className="stat-card">
            <span>Duração</span>
            <strong>{processed.stats.durationMin} min</strong>
          </div>
          <div className="stat-card">
            <span>Vel. Máxima</span>
            <strong>{processed.stats.maxSpeedKmh} km/h</strong>
          </div>
          <div className="stat-card">
            <span>Sprints (&gt;18 km/h)</span>
            <strong>{processed.stats.sprintCount}</strong>
          </div>
        </section>

        <section className="zones-card">
          <div className="zones-labels">
            <span>Defesa {processed.stats.zones.defense}%</span>
            <span>Meio {processed.stats.zones.midfield}%</span>
            <span>Ataque {processed.stats.zones.attack}%</span>
          </div>
          <div className="zones-bar">
            <div
              className="zone-def"
              style={{ width: `${processed.stats.zones.defense}%` }}
            />
            <div
              className="zone-mid"
              style={{ width: `${processed.stats.zones.midfield}%` }}
            />
            <div
              className="zone-att"
              style={{ width: `${processed.stats.zones.attack}%` }}
            />
          </div>
        </section>

        <section className="controls-card">
          <div className="toggles-row">
            <label className="chip">
              <input
                type="checkbox"
                checked={showHeatmap}
                onChange={(e) => setShowHeatmap(e.target.checked)}
              />
              Mapa de Calor
            </label>
            <label className="chip">
              <input
                type="checkbox"
                checked={showSprints}
                onChange={(e) => setShowSprints(e.target.checked)}
              />
              Sprints (Azul)
            </label>
            <label className="chip">
              <input
                type="checkbox"
                checked={showTrack}
                onChange={(e) => setShowTrack(e.target.checked)}
              />
              Trajeto
            </label>
            <button
              className="btn btn-secondary"
              onClick={() => setFlipSide((v) => !v)}
            >
              Inverter Lado ⇄
            </button>
          </div>

          <div className="sliders-grid">
            <label>
              <span>Rotação do Campo ({rotationDeg}°)</span>
              <input
                type="range"
                min={-180}
                max={180}
                value={rotationDeg}
                onChange={(e) => setRotationDeg(Number(e.target.value))}
              />
            </label>
            <label>
              <span>Intensidade ({Math.round(intensity * 100)}%)</span>
              <input
                type="range"
                min={0.3}
                max={1.5}
                step={0.05}
                value={intensity}
                onChange={(e) => setIntensity(Number(e.target.value))}
              />
            </label>
            <label>
              <span>Raio do Calor ({radius}px)</span>
              <input
                type="range"
                min={12}
                max={42}
                value={radius}
                onChange={(e) => setRadius(Number(e.target.value))}
              />
            </label>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
