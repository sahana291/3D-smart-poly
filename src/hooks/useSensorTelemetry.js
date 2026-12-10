import { useCallback, useEffect, useRef, useState } from 'react';

const POLL_INTERVAL_MS = 2000;
const REQUEST_TIMEOUT_MS = 1800;

function getApiBase() {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.replace(/\/+$/, '');
  }
  if (import.meta.env.DEV) {
    return '';
  }
  return 'http://127.0.0.1:8000';
}

export function useSensorTelemetry() {
  const [connectionState, setConnectionState] = useState('connecting');
  const [sensorData, setSensorData] = useState(null);
  const [sensorHistory, setSensorHistory] = useState([]);
  const [systemStatus, setSystemStatus] = useState(null);
  const [plantGrowth, setPlantGrowth] = useState(null);
  const [errorReason, setErrorReason] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  const apiBaseRef = useRef(getApiBase());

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

  const resetSimulation = useCallback(async () => {
    const apiBase = apiBaseRef.current;
    setIsResetting(true);
    try {
      const res = await fetch(`${apiBase}/api/plant/growth/reset`, {
        method: 'POST',
        cache: 'no-store',
      });
      if (res.ok) {
        const resetJson = await res.json();
        setPlantGrowth(resetJson);
        await fetchAll();
      }
    } catch {
      // Handled by next polling cycle if unreachable
    } finally {
      setIsResetting(false);
    }
  }, [fetchAll]);

  const fanStatus =
    connectionState === 'connected' && sensorData?.fan_status === 'ON' ? 'ON' : 'OFF';

  const growthScale =
    connectionState === 'connected' && typeof plantGrowth?.scale_factor === 'number'
      ? plantGrowth.scale_factor
      : 0.18;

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
    resetSimulation,
  };
}
