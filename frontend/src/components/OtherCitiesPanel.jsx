import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import WeatherIcon from './WeatherIcon';
import { formatTemp, getWeatherPresentation } from '../utils/weather';
import { getWeatherPhoto } from '../utils/weatherImagery';

export default function OtherCitiesPanel({
  citiesWeather = [],
  loading = false,
  tempUnit = 'C',
  onSelectCity,
  onRefresh,
}) {
  const [failedSrcs, setFailedSrcs] = useState({});

  return (
    <section
      aria-label="Other cities weather conditions"
      className="wq-card flex flex-col p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
            Other Cities
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click a city to inspect live conditions
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh other cities weather"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-600 transition hover:bg-slate-100 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 dark:border-white/[0.08] dark:bg-[#171c26] dark:text-slate-300 dark:hover:border-white/20"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading && citiesWeather.length === 0 ? (
        <div className="space-y-2" aria-busy="true">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-[58px] animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />
          ))}
        </div>
      ) : citiesWeather.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 p-6 text-center dark:border-white/[0.08]">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Live city comparison data is temporarily unavailable.
          </p>
          <button
            type="button"
            onClick={onRefresh}
            className="mt-3 min-h-[38px] rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {citiesWeather.map((city) => {
            const presentation = getWeatherPresentation(city.weather_code, city.is_day);
            const photoUrl = getWeatherPhoto(city.weather_code, city.is_day);
            const showPhoto = Boolean(photoUrl) && !failedSrcs[city.locationName];

            return (
              <button
                key={city.locationName}
                type="button"
                onClick={() =>
                  onSelectCity({
                    locationName: city.locationName,
                    resolvedName: city.resolvedName,
                    country: city.country,
                    latitude: city.latitude,
                    longitude: city.longitude,
                    isPreciseLocation: false,
                  })
                }
                className={`group relative flex min-h-[58px] w-full items-center justify-between overflow-hidden rounded-xl border border-slate-200/60 bg-gradient-to-r px-4 py-2 text-left shadow-sm transition hover:border-cyan-400/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 dark:border-white/[0.08] ${presentation.heroGradient}`}
              >
                {showPhoto && (
                  <img
                    src={photoUrl}
                    alt=""
                    aria-hidden="true"
                    onError={() =>
                      setFailedSrcs((prev) => ({ ...prev, [city.locationName]: true }))
                    }
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none"
                  />
                )}
                {/* Directional scrim for bright-sky legibility */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070b12]/85 via-[#070b12]/45 to-[#070b12]/80"
                />

                <div className="relative z-10 min-w-0 pr-3">
                  <p className="truncate text-sm font-semibold tracking-tight text-white sm:text-base">
                    {city.locationName}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-white/85">
                    <WeatherIcon
                      weatherCode={city.weather_code}
                      isDay={city.is_day}
                      className="h-3.5 w-3.5 shrink-0 text-cyan-300"
                    />
                    <span className="truncate">{city.condition || '—'}</span>
                  </p>
                </div>

                <div className="relative z-10 shrink-0 text-right">
                  <p className="text-xl font-semibold tracking-tight tabular-nums text-white sm:text-2xl">
                    {formatTemp(city.temperature_c, tempUnit, 0)}
                  </p>
                  <p className="font-mono text-[11px] tabular-nums text-white/80">
                    H:{formatTemp(city.temp_max_c, tempUnit, 0)} L:
                    {formatTemp(city.temp_min_c, tempUnit, 0)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
