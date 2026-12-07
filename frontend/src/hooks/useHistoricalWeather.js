import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchHistoricalWeather, isRequestCanceled } from '../services/api';

function buildHistoricalKey(lat, lon, startDate, endDate) {
  return `${Number(lat).toFixed(4)},${Number(lon).toFixed(4)}:${startDate}:${endDate}`;
}

export function useHistoricalWeather(latitude, longitude, startDate, endDate) {
  const cacheRef = useRef(new Map());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [forceToken, setForceToken] = useState(0);

  const refresh = useCallback(() => {
    const key = buildHistoricalKey(latitude, longitude, startDate, endDate);
    cacheRef.current.delete(key);
    setForceToken((n) => n + 1);
  }, [latitude, longitude, startDate, endDate]);

  useEffect(() => {
    const key = buildHistoricalKey(latitude, longitude, startDate, endDate);
    const cached = cacheRef.current.get(key);
    const controller = new AbortController();

    async function load() {
      if (cached && forceToken >= 0) {
        setData(cached);
        setError(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const result = await fetchHistoricalWeather(
          latitude,
          longitude,
          startDate,
          endDate,
          { signal: controller.signal }
        );
        cacheRef.current.set(key, result);
        setData(result);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        setData(null);
        setError(err.message);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    load();
    return () => controller.abort();
  }, [latitude, longitude, startDate, endDate, forceToken]);

  return { data, loading, error, refresh };
}
