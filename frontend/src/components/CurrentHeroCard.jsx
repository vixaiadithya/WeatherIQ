import { BookmarkPlus, Calendar, MapPin, RefreshCw, Search } from 'lucide-react';
import WeatherIcon from './WeatherIcon';
import {
  formatClockTime,
  formatShortDate,
  formatTemp,
  getWeatherPresentation,
} from '../utils/weather';

export default function CurrentHeroCard({
  activeLocation,
  current,
  tempUnit,
  loading,
  onRefresh,
  onFocusSearch,
  onSaveCurrent,
  onSaveForecast,
  canSaveForecast,
}) {
  const presentation = getWeatherPresentation(current?.weather_code, current?.is_day);
  const datePart = current?.observed_at?.split('T')[0];

  return (
    <section
      aria-label="Current weather overview"
      className={`relative flex h-full flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br p-6 shadow-lg ${presentation.heroGradient}`}
    >
      {/* Subtle layered atmospheric SVG clouds */}
      <svg
        aria-hidden="true"
        viewBox="0 0 400 220"
        className="pointer-events-none absolute -right-10 -top-6 h-56 w-80 opacity-20"
      >
        <circle cx="290" cy="70" r="56" fill="white" fillOpacity="0.28" />
        <ellipse cx="220" cy="125" rx="95" ry="38" fill="white" fillOpacity="0.32" />
        <ellipse cx="300" cy="135" rx="75" ry="30" fill="white" fillOpacity="0.25" />
      </svg>

      {/* Top Action Row */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold backdrop-blur-sm ${presentation.accentBadge}`}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
          {current?.is_day === false ? 'Nighttime' : 'Daytime'} ·{' '}
          {current?.timezone_abbreviation || 'Local'}
        </span>

        <div className="flex items-center gap-2">
          {onFocusSearch && (
            <button
              type="button"
              onClick={onFocusSearch}
              aria-label="Focus location search"
              className="rounded-full bg-white/15 p-2 text-white backdrop-blur-sm transition hover:bg-white/25"
            >
              <Search className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh weather data"
            className="rounded-full bg-white/15 p-2 text-white backdrop-blur-sm transition hover:bg-white/25 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Temperature & Condition */}
      <div className="relative z-10 my-5 flex items-center justify-between gap-4">
        <div>
          <WeatherIcon
            weatherCode={current?.weather_code}
            isDay={current?.is_day}
            className="h-16 w-16 drop-shadow-md"
            label={current?.condition}
          />
          <p className="mt-3 text-5xl font-bold tracking-tight sm:text-6xl">
            {formatTemp(current?.temperature_c, tempUnit, 0)}
          </p>
          <p className="mt-1.5 text-base font-medium text-white/90">{current?.condition || '—'}</p>
        </div>
      </div>

      {/* Location, Local Time & Save Actions */}
      <div className="relative z-10 space-y-3 border-t border-white/20 pt-4">
        <div className="space-y-1.5 text-sm">
          <div className="flex items-center gap-2 font-semibold text-white">
            <MapPin className="h-4 w-4 shrink-0 text-white/85" aria-hidden="true" />
            <span className="truncate">
              {activeLocation.resolvedName || activeLocation.locationName}
              {activeLocation.country ? `, ${activeLocation.country}` : ''}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/80">
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {formatShortDate(datePart)} · {formatClockTime(current?.observed_at)} (
              {current?.timezone || 'UTC'})
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={onSaveCurrent}
            disabled={!current}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/20 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-white/30 disabled:opacity-50"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            Save Current
          </button>
          <button
            type="button"
            onClick={onSaveForecast}
            disabled={!canSaveForecast}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-black/15 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-black/25 disabled:opacity-50"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            Save 5-Day
          </button>
        </div>
      </div>
    </section>
  );
}
