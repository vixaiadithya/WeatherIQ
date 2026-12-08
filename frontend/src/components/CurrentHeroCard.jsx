import { useState } from 'react';
import { BookmarkPlus, Calendar, MapPin, RefreshCw, Search } from 'lucide-react';
import WeatherIcon from './WeatherIcon';
import {
  formatClockTime,
  formatShortDate,
  formatTemp,
  getWeatherPresentation,
} from '../utils/weather';
import { getWeatherPhoto } from '../utils/weatherImagery';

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
  const photoUrl = getWeatherPhoto(current?.weather_code, current?.is_day);
  const [failedSrc, setFailedSrc] = useState(null);
  const showPhoto = Boolean(photoUrl) && failedSrc !== photoUrl;
  const datePart = current?.observed_at?.split('T')[0];

  return (
    <section
      aria-label="Current weather overview"
      className={`relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-br p-5 shadow-lg dark:border-white/[0.1] ${presentation.heroGradient}`}
    >
      {/* Decorative Weather Photograph + Directional Scrim for Text Contrast */}
      {showPhoto && (
        <img
          src={photoUrl}
          alt=""
          aria-hidden="true"
          onError={() => setFailedSrc(photoUrl)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070b12]/90 via-[#070b12]/45 to-[#070b12]/35"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070b12]/70 via-[#070b12]/25 to-transparent"
      />

      {/* Top Status & Quick Action Row */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
          {current?.is_day === false ? 'Nighttime' : 'Daytime'} ·{' '}
          {current?.timezone_abbreviation || 'Local'}
        </span>

        <div className="flex items-center gap-2">
          {onFocusSearch && (
            <button
              type="button"
              onClick={onFocusSearch}
              aria-label="Focus location search"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white backdrop-blur-md transition hover:bg-black/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
            >
              <Search className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh weather data"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white backdrop-blur-md transition hover:bg-black/55 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Primary Weather Group: Icon, Temperature, Condition */}
      <div className="relative z-10 my-4 flex items-end justify-between gap-4">
        <div>
          <WeatherIcon
            weatherCode={current?.weather_code}
            isDay={current?.is_day}
            className="h-12 w-12 text-white drop-shadow"
            label={current?.condition}
          />
          <p className="mt-2.5 text-5xl font-semibold tracking-tight tabular-nums text-white sm:text-[52px]">
            {formatTemp(current?.temperature_c, tempUnit, 0)}
          </p>
          <p className="mt-1 text-sm font-medium text-white/90">{current?.condition || '—'}</p>
        </div>
      </div>

      {/* Divider + Location, Observation Time & Save Actions */}
      <div className="relative z-10 space-y-3 border-t border-white/20 pt-3.5">
        <div className="space-y-1 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
            <span className="truncate">
              {activeLocation.resolvedName || activeLocation.locationName}
              {activeLocation.country ? `, ${activeLocation.country}` : ''}
            </span>
          </div>
          <div className="flex items-center gap-2 text-white/80">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-white/75" aria-hidden="true" />
            <span className="truncate">
              {formatShortDate(datePart)} · {formatClockTime(current?.observed_at)} (
              {current?.timezone || 'UTC'})
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onSaveCurrent}
            disabled={!current}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/20 bg-black/40 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-black/60 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <BookmarkPlus className="h-3.5 w-3.5 text-cyan-300" />
            Save Current
          </button>
          <button
            type="button"
            onClick={onSaveForecast}
            disabled={!canSaveForecast}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/20 bg-black/40 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-black/60 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <BookmarkPlus className="h-3.5 w-3.5 text-cyan-300" />
            Save 5-Day
          </button>
        </div>
      </div>
    </section>
  );
}
