import type { TrackPoint } from './gpxParser';

export interface StravaConfig {
  clientId: string;
  clientSecret: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
}

export interface StravaActivity {
  id: number;
  name: string;
  sport_type: string;
  start_date_local: string;
  distance: number;
  moving_time: number;
  has_heartrate?: boolean;
}

const STORAGE_KEY = 'futmap_strava_config';

export function loadStravaConfig(): StravaConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StravaConfig) : null;
  } catch {
    return null;
  }
}

export function saveStravaConfig(config: StravaConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export function clearStravaConfig(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function getStravaAuthUrl(clientId: string): string {
  const redirectUri = window.location.origin + window.location.pathname;
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    approval_prompt: 'auto',
    scope: 'activity:read_all',
  });
  return `https://www.strava.com/oauth/authorize?${params.toString()}`;
}

export async function exchangeStravaCode(
  clientId: string,
  clientSecret: string,
  code: string
): Promise<StravaConfig> {
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: 'authorization_code',
    }),
  });

  if (!res.ok) {
    throw new Error('Falha ao autenticar no Strava. Verifique Client ID e Client Secret.');
  }

  const data = await res.json();
  const config: StravaConfig = {
    clientId,
    clientSecret,
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: data.expires_at,
  };
  saveStravaConfig(config);
  return config;
}

export async function fetchStravaActivities(accessToken: string): Promise<StravaActivity[]> {
  const res = await fetch('https://www.strava.com/api/v3/athlete/activities?per_page=20', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error('Sessão do Strava expirada ou inválida. Reconecte sua conta.');
  }
  return (await res.json()) as StravaActivity[];
}

export async function fetchStravaActivityTrack(
  accessToken: string,
  activityId: number
): Promise<TrackPoint[]> {
  const res = await fetch(
    `https://www.strava.com/api/v3/activities/${activityId}/streams?keys=latlng,time,velocity_smooth,heartrate&key_by_type=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error('Não foi possível baixar os dados GPS desta atividade.');
  }

  const streams = await res.json();
  const latlng: [number, number][] | undefined = streams.latlng?.data;
  const time: number[] | undefined = streams.time?.data;
  const velocity: number[] | undefined = streams.velocity_smooth?.data;
  const hr: number[] | undefined = streams.heartrate?.data;

  if (!latlng || latlng.length < 2) {
    throw new Error('Esta atividade não possui trilha GPS gravada.');
  }

  return latlng.map(([lat, lon], idx) => ({
    lat,
    lon,
    time: time?.[idx] ?? idx,
    speed: velocity?.[idx],
    hr: hr?.[idx],
  }));
}
