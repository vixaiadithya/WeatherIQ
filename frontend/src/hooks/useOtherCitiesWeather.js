import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchCurrentWeather,
  fetchForecast,
  isRequestCanceled,
} from '../services/api';

const PRESET_CITIES = [
  {
    locationName: 'London',
    resolvedName: 'London, England',
    country: 'United Kingdom',
    latitude: 51.5085,
    longitude: -0.1257,
  },
  {
    locationName: 'New York',
    resolvedName: 'New York, New York',
    country: 'United States',
    latitude: 40.7143,
    longitude: -74.006,
  },
  {
    locationName: 'Tokyo',
    resolvedName: 'Tokyo, Tokyo',
    country: 'Japan',
    latitude: 35.6895,
    longitude: 139.6917,
  },
  {
    locationName: 'Singapore',
    resolvedName: 'Singapore',
    country: 'Singapore',
    latitude: 1.2897,
    longitude: 103.8501,
  },
  {
    locationName: 'Chennai',
    resolvedName: 'Chennai, Tamil Nadu',
    country: 'India',
    latitude: 13.0878,
    longitude: 80.2785,
  },
];

export function useOtherCitiesWeather(activeLocation) {
  const cacheRef = useRef(new Map());
  const [citiesWeather, setCitiesWeather] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);

  const targetCities = useMemo(() => {
    const activeName = (activeLocation?.locationName || '').toLowerCase();
    return PRESET_CITIES.filter(
      (c) =>
        c.locationName.toLowerCase() !== activeName &&
        (Math.abs(c.latitude - Number(activeLocation?.latitude)) > 0.05 ||
          Math.abs(c.longitude - Number(activeLocation?.longitude)) > 0.05)
    ).slice(0, 4);
  }, [activeLocation?.locationName, activeLocation?.latitude, activeLocation?.longitude]);

  const refresh = useCallback(() => {
    targetCities.forEach((city) => cacheRef.current.delete(city.locationName));
    setRefreshToken((n) => n + 1);
  }, [targetCities]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadCities() {
      const allCached = targetCities.every((city) => cacheRef.current.has(city.locationName));
      if (allCached) {
        setCitiesWeather(
          targetCities.map((city) => ({
            ...city,
            ...cacheRef.current.get(city.locationName),
          }))
        );
        setLoading(false);
        return;
      }

      setLoading(true);
      const settled = await Promise.allSettled(
        targetCities.map(async (city) => {
          const existing = cacheRef.current.get(city.locationName);
          if (existing) {
            return { ...city, ...existing };
          }
          const [currentData, forecastData] = await Promise.all([
            fetchCurrentWeather(city.latitude, city.longitude, { signal: controller.signal }),
            fetchForecast(city.latitude, city.longitude, 1, { signal: controller.signal }),
          ]);
          const todayDaily = forecastData?.daily?.[0] || {};
          const payload = {
            temperature_c: currentData.temperature_c,
            condition: currentData.condition,
            weather_code: currentData.weather_code,
            is_day: currentData.is_day,
            temp_max_c: todayDaily.temp_max_c ?? null,
            temp_min_c: todayDaily.temp_min_c ?? null,
          };
          cacheRef.current.set(city.locationName, payload);
          return { ...city, ...payload };
        })
      );

      if (controller.signal.aborted) return;

      const resolved = settled
        .filter((res) => res.status === 'fulfilled')
        .map((res) => res.value);

      if (settled.some((res) => res.status === 'rejected' && isRequestCanceled(res.reason))) {
        return;
      }

      setCitiesWeather(resolved);
      setLoading(false);
    }

    loadCities();
    return () => controller.abort();
  }, [targetCities, refreshToken]);

  return { citiesWeather, loading, refresh };
}
