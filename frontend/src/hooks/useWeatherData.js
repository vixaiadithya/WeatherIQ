import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchCurrentWeather,
  fetchForecast,
  isRequestCanceled,
} from '../services/api';

function buildCoordKey(latitude, longitude) {
  return `${Number(latitude).toFixed(4)},${Number(longitude).toFixed(4)}`;
}

export function useWeatherData(latitude, longitude) {
  const cacheRef = useRef(new Map());
  const [current, setCurrent] = useState(null);
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [forceToken, setForceToken] = useState(0);

  const refresh = useCallback(() => {
    const key = buildCoordKey(latitude, longitude);
    cacheRef.current.delete(key);
    setForceToken((n) => n + 1);
  }, [latitude, longitude]);

  useEffect(() => {
    const key = buildCoordKey(latitude, longitude);
    const cached = cacheRef.current.get(key);
    const controller = new AbortController();

    async function loadWeather() {
      if (cached && forceToken >= 0) {
        setCurrent(cached.current);
        setForecast(cached.forecast);
        setError(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const [currentData, forecastData] = await Promise.all([
          fetchCurrentWeather(latitude, longitude, { signal: controller.signal }),
          fetchForecast(latitude, longitude, 5, { signal: controller.signal }),
        ]);
        cacheRef.current.set(key, { current: currentData, forecast: forecastData });
        setCurrent(currentData);
        setForecast(forecastData);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        setCurrent(null);
        setForecast(null);
        setError(err.message);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadWeather();
    return () => controller.abort();
  }, [latitude, longitude, forceToken]);

  return { current, forecast, loading, error, refresh };
}
