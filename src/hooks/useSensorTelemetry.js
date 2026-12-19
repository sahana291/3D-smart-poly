import { useCallback, useEffect, useRef, useState } from 'react';

const POLL_INTERVAL_MS = 2000;
const WEATHER_REFRESH_MS = 300000;
const WEATHER_DEDUPE_MS = 5000;
const REQUEST_TIMEOUT_MS = 8000;
const WEATHER_TIMEOUT_MS = 15000;
const DIRECT_OPEN_METEO_TIMEOUT_MS = 10000;

const WMO_WEATHER_LABELS = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  80: 'Rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
};

const WEATHER_UNAVAILABLE_FALLBACK = {
  configured: true,
  status: 'UNAVAILABLE',
  provider: 'Open-Meteo / MET Norway',
  message: 'Outdoor weather is temporarily unavailable. Please try again shortly.',
  current: null,
  forecast: [],
};

function getApiBase() {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    const trimmed = configured
      .trim()
      .replace(/^["']+|["']+$/g, '')
      .replace(/\/+$/, '');
    // Reject plaintext remote HTTP API targets in production builds
    if (import.meta.env.PROD && /^http:\/\//i.test(trimmed)) {
      console.warn('[SMARTPOLY Telemetry] Ignoring insecure http:// VITE_API_BASE_URL in production.');
      return '';
    }
    return trimmed;
  }
  // Use same-origin relative `/api/*` via Vite dev proxy or production HTTPS reverse proxy
  return '';
}

function toFiniteNumberOrNull(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const num = Number(val);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

function normalizeSensorPayload(raw) {
  const item = Array.isArray(raw) ? raw[0] : raw;
  if (!item || typeof item !== 'object') return null;
  const temperature = toFiniteNumberOrNull(item.temperature);
  if (temperature === null) return null;

  return {
    ...item,
    temperature,
    humidity: toFiniteNumberOrNull(item.humidity),
    light_intensity: toFiniteNumberOrNull(item.light_intensity ?? item.light),
    soil_moisture: toFiniteNumberOrNull(item.soil_moisture),
    fan_status: String(item.fan_status || 'OFF').toUpperCase() === 'ON' ? 'ON' : 'OFF',
  };
}

async function fetchJsonEndpoint(url, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok) {
      return { ok: false, status: res.status, data: null, error: `HTTP ${res.status}` };
    }
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: `Unexpected content-type: ${contentType || 'unknown'}`,
      };
    }
    const data = await res.json();
    return { ok: true, status: res.status, data, error: '' };
  } catch (err) {
    const reason = err?.name === 'AbortError' ? `TIMEOUT (${timeoutMs}ms)` : err?.message || 'NETWORK_ERROR';
    return { ok: false, status: 0, data: null, error: reason };
  } finally {
    clearTimeout(timeoutId);
  }
}

export function normalizeDirectOpenMeteoResponse(omData, locationLabel = 'Coimbatore, Tamil Nadu') {
  if (!omData || typeof omData !== 'object' || !omData.current || typeof omData.current !== 'object') {
    return null;
  }
  const cur = omData.current;
  const temperatureC = toFiniteNumberOrNull(cur.temperature_2m);
  if (temperatureC === null) return null;

  const humidityPct = toFiniteNumberOrNull(cur.relative_humidity_2m);
  const rawRain = toFiniteNumberOrNull(cur.rain) ?? toFiniteNumberOrNull(cur.precipitation);
  const rainMm = rawRain !== null ? Math.round(rawRain * 100) / 100 : null;

  const hourly = omData.hourly && typeof omData.hourly === 'object' ? omData.hourly : {};
  const times = Array.isArray(hourly.time) ? hourly.time : [];
  const temps = Array.isArray(hourly.temperature_2m) ? hourly.temperature_2m : [];
  const hums = Array.isArray(hourly.relative_humidity_2m) ? hourly.relative_humidity_2m : [];
  const probs = Array.isArray(hourly.precipitation_probability) ? hourly.precipitation_probability : [];

  const curHourPrefix = typeof cur.time === 'string' ? cur.time.slice(0, 13) : '';
  let hourIdx = 0;
  if (curHourPrefix && times.length > 0) {
    const matchedIdx = times.findIndex((ts) => typeof ts === 'string' && ts.startsWith(curHourPrefix));
    if (matchedIdx >= 0) hourIdx = matchedIdx;
  }

  const rainProbabilityPct =
    toFiniteNumberOrNull(probs[hourIdx]) ?? toFiniteNumberOrNull(probs[0]) ?? null;

  const forecast = [];
  for (let i = hourIdx; i < Math.min(times.length, hourIdx + 5); i += 1) {
    const rawTime = typeof times[i] === 'string' ? times[i] : String(i);
    forecast.push({
      time: rawTime.length >= 5 ? rawTime.slice(-5) : rawTime,
      temp_c: toFiniteNumberOrNull(temps[i]),
      humidity_pct: toFiniteNumberOrNull(hums[i]),
      rain_probability_pct: toFiniteNumberOrNull(probs[i]),
      condition: 'Forecast',
    });
  }

  const wmoCode = cur.weather_code;
  const condition = WMO_WEATHER_LABELS[wmoCode] || 'Live Ambient';

  return {
    configured: true,
    status: 'OK',
    provider: 'Open-Meteo (Browser Fallback)',
    api_requirement: 'Direct Open-Meteo fallback after backend weather unavailable.',
    current: {
      temperature_c: temperatureC,
      humidity_pct: humidityPct,
      rain_mm: rainMm,
      rain_probability_pct: rainProbabilityPct,
      condition,
      location: String(locationLabel || 'Tamil Nadu'),
    },
    forecast,
    cached: false,
  };
}

export async function resolveRegionWeatherWithFallback({
  apiBase = '',
  lat = 11.0168,
  lon = 76.9558,
  locationLabel = 'Coimbatore, Tamil Nadu',
  fetchFn = fetchJsonEndpoint,
} = {}) {
  const safeLocation = String(locationLabel || 'Tamil Nadu');
  const backendParams = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    location: safeLocation,
  });

  const backendRes = await fetchFn(
    `${apiBase}/api/weather/current?${backendParams.toString()}`,
    WEATHER_TIMEOUT_MS
  );

  if (
    backendRes?.ok &&
    backendRes.data &&
    typeof backendRes.data === 'object' &&
    backendRes.data.status === 'OK' &&
    backendRes.data.current &&
    typeof backendRes.data.current === 'object' &&
    toFiniteNumberOrNull(backendRes.data.current.temperature_c) !== null
  ) {
    return {
      ...backendRes.data,
      provider: backendRes.data.provider || 'SMARTPOLY Backend',
    };
  }

  console.warn(
    '[SMARTPOLY Weather] Backend weather unavailable (%s); attempting direct Open-Meteo browser fallback.',
    backendRes?.error || backendRes?.data?.status || 'UNAVAILABLE'
  );

  const omParams = new URLSearchParams({
    latitude: Number(lat).toFixed(4),
    longitude: Number(lon).toFixed(4),
    current: 'temperature_2m,relative_humidity_2m,rain,precipitation,weather_code',
    hourly: 'temperature_2m,relative_humidity_2m,precipitation_probability',
    timezone: 'auto',
    forecast_days: '1',
  });
  const omRes = await fetchFn(
    `https://api.open-meteo.com/v1/forecast?${omParams.toString()}`,
    DIRECT_OPEN_METEO_TIMEOUT_MS
  );

  if (omRes?.ok && omRes.data) {
    const normalized = normalizeDirectOpenMeteoResponse(omRes.data, safeLocation);
    if (normalized) {
      return normalized;
    }
  }

  return { ...WEATHER_UNAVAILABLE_FALLBACK };
}

export function useSensorTelemetry() {
  const [connectionState, setConnectionState] = useState('connecting');
  const [sensorData, setSensorData] = useState(null);
  const [sensorHistory, setSensorHistory] = useState([]);
  const [systemStatus, setSystemStatus] = useState(null);
  const [plantGrowth, setPlantGrowth] = useState(null);
  const [tulsiAdvisory, setTulsiAdvisory] = useState(null);
  const [roseAdvisory, setRoseAdvisory] = useState(null);
  const [fanControl, setFanControl] = useState(null);
  const [weatherData, setWeatherData] = useState(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [errorReason, setErrorReason] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [resetError, setResetError] = useState('');

  const apiBaseRef = useRef(getApiBase());
  const inFlightRef = useRef(false);
  const loggedConfigRef = useRef(false);
  const lastLoggedIssueRef = useRef('');
  const weatherInFlightRef = useRef({ key: '', promise: null });
  const weatherRecentRef = useRef({ key: '', fetchedAt: 0, data: null });

  useEffect(() => {
    if (loggedConfigRef.current) return;
    loggedConfigRef.current = true;
    const base = apiBaseRef.current;
    console.info('[SMARTPOLY Telemetry] Configured API base:', base || 'same-origin (/api)');
    if (
      import.meta.env.PROD &&
      !base &&
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.pages.dev')
    ) {
      console.warn(
        '[SMARTPOLY Telemetry] VITE_API_BASE_URL is unset on *.pages.dev; /api/* calls will hit Pages origin instead of Render.'
      );
    }
  }, []);

  const clearResetError = useCallback(() => {
    setResetError('');
  }, []);

  const fetchAll = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;

    const apiBase = apiBaseRef.current;
    try {
      const [latestRes, statusRes, growthRes, historyRes, advisoryRes, roseAdvisoryRes, fanRes] = await Promise.all([
        fetchJsonEndpoint(`${apiBase}/api/sensors/latest`),
        fetchJsonEndpoint(`${apiBase}/api/system/status`),
        fetchJsonEndpoint(`${apiBase}/api/plant/growth`),
        fetchJsonEndpoint(`${apiBase}/api/sensors/history?limit=40`),
        fetchJsonEndpoint(`${apiBase}/api/advisory/tulsi`),
        fetchJsonEndpoint(`${apiBase}/api/advisory/rose`),
        fetchJsonEndpoint(`${apiBase}/api/fan-control/latest`),
      ]);

      // 1. Apply independent auxiliary endpoints cleanly without failing the primary sensor feed
      if (statusRes.ok && statusRes.data && typeof statusRes.data === 'object') {
        setSystemStatus(statusRes.data);
      }

      if (growthRes.ok && growthRes.data && typeof growthRes.data === 'object') {
        setPlantGrowth(growthRes.data);
      }

      if (advisoryRes.ok && advisoryRes.data && typeof advisoryRes.data === 'object') {
        setTulsiAdvisory(advisoryRes.data);
      }

      if (roseAdvisoryRes.ok && roseAdvisoryRes.data && typeof roseAdvisoryRes.data === 'object') {
        setRoseAdvisory(roseAdvisoryRes.data);
      }

      if (fanRes.ok && fanRes.data && typeof fanRes.data === 'object') {
        setFanControl(fanRes.data);
      }

      if (historyRes.ok && historyRes.data) {
        const rawList = Array.isArray(historyRes.data)
          ? historyRes.data
          : Array.isArray(historyRes.data.readings)
            ? historyRes.data.readings
            : null;
        if (rawList) {
          const normalized = rawList.map(normalizeSensorPayload).filter(Boolean).reverse();
          setSensorHistory(normalized);
        }
      }

      // 2. Primary telemetry evaluation
      const parsedLatest = latestRes.ok ? normalizeSensorPayload(latestRes.data) : null;
      if (parsedLatest) {
        setSensorData(parsedLatest);
        setConnectionState('connected');
        setErrorReason('');
        lastLoggedIssueRef.current = '';
        return;
      }

      if (latestRes.status === 503 || (statusRes.ok && latestRes.status !== 0)) {
        setConnectionState('connected');
        setSensorData(null);
        setErrorReason(
          latestRes.status === 503 ? 'WAITING FOR SENSOR DATA' : latestRes.error || 'TELEMETRY PENDING'
        );
        return;
      }

      // Only mark disconnected when neither telemetry nor status endpoint succeeded
      const diagnostic = `latest=[${latestRes.error || 'failed'}], status=[${statusRes.error || 'failed'}]`;
      if (lastLoggedIssueRef.current !== diagnostic) {
        lastLoggedIssueRef.current = diagnostic;
        console.warn('[SMARTPOLY Telemetry] Backend connection failed:', diagnostic);
      }
      setConnectionState('disconnected');
      setSensorData(null);
      setSensorHistory([]);
      setSystemStatus(null);
      setPlantGrowth(null);
      setTulsiAdvisory(null);
      setRoseAdvisory(null);
      setFanControl(null);
      setWeatherData(null);
      setErrorReason(diagnostic.includes('TIMEOUT') ? 'TIMEOUT' : 'UNREACHABLE');
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const poll = () => {
      if (active) fetchAll();
    };
    poll();
    const intervalId = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [fetchAll]);

  const resetSimulation = useCallback(
    async (adminToken = '') => {
      const apiBase = apiBaseRef.current;
      setIsResetting(true);
      setResetError('');
      try {
        const headers = {};
        if (typeof adminToken === 'string' && adminToken.trim().length > 0) {
          headers['X-Admin-Token'] = adminToken.trim();
        }
        const res = await fetch(`${apiBase}/api/plant/growth/reset`, {
          method: 'POST',
          headers,
          cache: 'no-store',
        });
        if (res.ok) {
          const resetJson = await res.json();
          setPlantGrowth(resetJson);
          await fetchAll();
          return { ok: true };
        }
        if (res.status === 401) {
          setResetError('INVALID ADMIN TOKEN');
          return { ok: false, status: 401 };
        }
        if (res.status === 403) {
          setResetError('ADMIN RESET DISABLED');
          return { ok: false, status: 403 };
        }
        if (res.status === 429) {
          setResetError('RATE LIMITED · RETRY LATER');
          return { ok: false, status: 429 };
        }
        setResetError('RESET FAILED');
        return { ok: false, status: res.status };
      } catch {
        setResetError('BACKEND UNREACHABLE');
        return { ok: false, status: 0 };
      } finally {
        setIsResetting(false);
      }
    },
    [fetchAll]
  );

  const runFanPrediction = useCallback(
    async (sensorPayload) => {
      const apiBase = apiBaseRef.current;
      try {
        const res = await fetch(`${apiBase}/api/fan-control/predict`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(sensorPayload),
          cache: 'no-store',
        });
        if (!res.ok) return null;
        const json = await res.json();
        setFanControl(json);
        return json;
      } catch {
        return null;
      }
    },
    []
  );

  const fetchRegionWeather = useCallback(
    async (lat = 11.0168, lon = 76.9558, locationLabel = 'Coimbatore, Tamil Nadu', options = {}) => {
      const apiBase = apiBaseRef.current;
      const force = Boolean(options?.force);
      const coordKey = `${Number(lat).toFixed(4)},${Number(lon).toFixed(4)}:${String(locationLabel || 'Tamil Nadu')}`;

      if (!force) {
        const recent = weatherRecentRef.current;
        if (recent.key === coordKey && recent.data && Date.now() - recent.fetchedAt < WEATHER_DEDUPE_MS) {
          setWeatherData(recent.data);
          setWeatherLoading(false);
          return recent.data;
        }
        if (weatherInFlightRef.current.key === coordKey && weatherInFlightRef.current.promise) {
          return weatherInFlightRef.current.promise;
        }
      }

      setWeatherLoading(true);
      const requestPromise = (async () => {
        try {
          const resolved = await resolveRegionWeatherWithFallback({
            apiBase,
            lat,
            lon,
            locationLabel,
          });
          setWeatherData(resolved);
          if (resolved.status === 'OK') {
            weatherRecentRef.current = { key: coordKey, fetchedAt: Date.now(), data: resolved };
          }
          return resolved;
        } finally {
          if (weatherInFlightRef.current.promise === requestPromise) {
            weatherInFlightRef.current = { key: '', promise: null };
          }
          setWeatherLoading(false);
        }
      })();

      weatherInFlightRef.current = { key: coordKey, promise: requestPromise };
      return requestPromise;
    },
    []
  );

  useEffect(() => {
    let active = true;
    const loadWeather = () => {
      if (active) fetchRegionWeather(11.0168, 76.9558, 'Coimbatore, Tamil Nadu');
    };
    loadWeather();
    const weatherInterval = setInterval(loadWeather, WEATHER_REFRESH_MS);
    return () => {
      active = false;
      clearInterval(weatherInterval);
    };
  }, [fetchRegionWeather]);

  const fetchMarketPrice = useCallback(async (crop = 'tomato', state = 'Tamil Nadu') => {
    const apiBase = apiBaseRef.current;
    try {
      const params = new URLSearchParams({ crop: String(crop || 'tomato'), state: String(state || 'Tamil Nadu') });
      const res = await fetch(`${apiBase}/api/market/prices?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        return { configured: false, status: 'UNAVAILABLE', records: [], official_links: [] };
      }
      return await res.json();
    } catch {
      return {
        configured: false,
        status: 'UNAVAILABLE',
        records: [],
        official_links: [
          { name: 'Agmarknet Portal (Govt. of India)', url: 'https://agmarknet.gov.in/' },
          { name: 'e-NAM National Market Trade Data', url: 'https://enam.gov.in/web/dashboard/trade-data' },
        ],
      };
    }
  }, []);

  const askAssistant = useCallback(async (message, history = [], preferredLanguage = 'auto') => {
    const apiBase = apiBaseRef.current;
    const trimmedHistory = (Array.isArray(history) ? history : [])
      .slice(-8)
      .map((item) => ({
        role: item.role === 'assistant' ? 'assistant' : 'user',
        content: String(item.content || '').slice(0, 1200),
      }))
      .filter((item) => item.content.length > 0);

    try {
      const res = await fetch(`${apiBase}/api/assistant/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: String(message || '').slice(0, 600),
          history: trimmedHistory,
          preferred_language: preferredLanguage,
        }),
        cache: 'no-store',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          error: json?.detail || 'Assistant request failed.',
        };
      }
      return { ok: true, data: json };
    } catch {
      return {
        ok: false,
        status: 0,
        error: 'Unable to reach SMARTPOLY backend assistant service.',
      };
    }
  }, []);

  const fanStatus =
    connectionState === 'connected' && sensorData?.fan_status === 'ON' ? 'ON' : 'OFF';

  const growthScale =
    connectionState === 'connected' && typeof plantGrowth?.scale_factor === 'number'
      ? plantGrowth.scale_factor
      : 0.18;

  const resetRequiresAuth =
    typeof systemStatus?.reset_requires_auth === 'boolean'
      ? systemStatus.reset_requires_auth
      : Boolean(import.meta.env.PROD);

  return {
    connectionState,
    sensorData,
    sensorHistory,
    systemStatus,
    plantGrowth,
    tulsiAdvisory,
    roseAdvisory,
    fanControl,
    weatherData,
    weatherLoading,
    fanStatus,
    growthScale,
    errorReason,
    isResetting,
    resetRequiresAuth,
    resetError,
    clearResetError,
    resetSimulation,
    runFanPrediction,
    fetchRegionWeather,
    fetchMarketPrice,
    askAssistant,
  };
}
