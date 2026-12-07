import { RefreshCw } from 'lucide-react';
import WeatherIcon from './WeatherIcon';
import { formatTemp, getWeatherPresentation } from '../utils/weather';

export default function OtherCitiesPanel({
  citiesWeather = [],
  loading = false,
  tempUnit = 'C',
  onSelectCity,
  onRefresh,
}) {
  return (
    <section
      aria-label="Other cities weather conditions"
      className="flex h-full flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Other Cities
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live global conditions — click any city to inspect
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh other cities weather"
          className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-600 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading && citiesWeather.length === 0 ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-[72px] animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      ) : citiesWeather.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 p-6 text-center dark:border-slate-800">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Live city comparison data is temporarily unavailable.
          </p>
          <button
            type="button"
            onClick={onRefresh}
            className="mt-3 rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {citiesWeather.map((city) => {
            const presentation = getWeatherPresentation(city.weather_code, city.is_day);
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
                className={`group relative flex w-full items-center justify-between overflow-hidden rounded-2xl bg-gradient-to-r px-5 py-3.5 text-left shadow-sm transition hover:scale-[1.01] hover:shadow-md ${presentation.heroGradient}`}
              >
                {/* Atmospheric glow accent */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-14 top-1/2 h-24 w-24 -translate-y-1/2 rounded-full bg-white/15 blur-xl transition group-hover:bg-white/25"
                />

                <div className="relative z-10 min-w-0">
                  <p className="truncate text-lg font-bold tracking-tight text-white">
                    {city.locationName}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-white/85">
                    <WeatherIcon
                      weatherCode={city.weather_code}
                      isDay={city.is_day}
                      className="h-3.5 w-3.5"
                    />
                    <span className="truncate">{city.condition}</span>
                  </p>
                </div>

                <div className="relative z-10 text-right">
                  <p className="text-2xl font-bold tracking-tight text-white">
                    {formatTemp(city.temperature_c, tempUnit, 0)}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-white/80">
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
