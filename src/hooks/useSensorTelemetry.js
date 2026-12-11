import { useCallback, useEffect, useRef, useState } from 'react';

const POLL_INTERVAL_MS = 2000;
const REQUEST_TIMEOUT_MS = 1800;

function getApiBase() {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    const trimmed = configured.trim().replace(/\/+$/, '');
    // Reject plaintext remote HTTP API targets in production builds
    if (import.meta.env.PROD && /^http:\/\//i.test(trimmed)) {
      return '';
    }
    return trimmed;
  }
  // Use same-origin relative `/api/*` via Vite dev proxy or production HTTPS reverse proxy
  return '';
}

export function useSensorTelemetry() {
  const [connectionState, setConnectionState] = useState('connecting');
  const [sensorData, setSensorData] = useState(null);
  const [sensorHistory, setSensorHistory] = useState([]);
  const [systemStatus, setSystemStatus] = useState(null);
  const [plantGrowth, setPlantGrowth] = useState(null);
  const [errorReason, setErrorReason] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [resetError, setResetError] = useState('');

  const apiBaseRef = useRef(getApiBase());

  const clearResetError = useCallback(() => {
    setResetError('');
  }, []);

  const fetchAll = useCallback(async () => {
    const apiBase = apiBaseRef.current;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const [latestRes, statusRes, growthRes, historyRes] = await Promise.all([
        fetch(`${apiBase}/api/sensors/latest`, {
          signal: controller.signal,
          cache: 'no-store',
        }),
        fetch(`${apiBase}/api/system/status`, {
          signal: controller.signal,
          cache: 'no-store',
        }),
        fetch(`${apiBase}/api/plant/growth`, {
          signal: controller.signal,
          cache: 'no-store',
        }),
        fetch(`${apiBase}/api/sensors/history?limit=40`, {
          signal: controller.signal,
          cache: 'no-store',
        }),
      ]);

      clearTimeout(timeoutId);

      if (!statusRes.ok) {
        throw new Error(`Backend returned HTTP ${statusRes.status}`);
      }

      const statusJson = await statusRes.json();
      setSystemStatus(statusJson);

      if (growthRes.ok) {
        const growthJson = await growthRes.json();
        setPlantGrowth(growthJson);
      } else {
        setPlantGrowth(null);
      }

      if (historyRes.ok) {
        const historyJson = await historyRes.json();
        const rows = Array.isArray(historyJson.readings) ? [...historyJson.readings].reverse() : [];
        setSensorHistory(rows);
      } else {
        setSensorHistory([]);
      }

      if (latestRes.status === 503) {
        setConnectionState('connected');
        setSensorData(null);
        setErrorReason('WAITING FOR SENSOR DATA');
        return;
      }

      if (!latestRes.ok) {
        throw new Error(`Telemetry HTTP ${latestRes.status}`);
      }

      const latestJson = await latestRes.json();
      setSensorData(latestJson);
      setConnectionState('connected');
      setErrorReason('');
    } catch (err) {
      clearTimeout(timeoutId);
      setConnectionState('disconnected');
      setSensorData(null);
      setSensorHistory([]);
      setSystemStatus(null);
      setPlantGrowth(null);
      setErrorReason(err?.name === 'AbortError' ? 'TIMEOUT' : 'UNREACHABLE');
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
    fanStatus,
    growthScale,
    errorReason,
    isResetting,
    resetRequiresAuth,
    resetError,
    clearResetError,
    resetSimulation,
  };
}
