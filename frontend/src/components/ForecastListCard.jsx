import WeatherIcon from './WeatherIcon';
import { addDaysIso, formatDayAndWeekday, formatTemp } from '../utils/weather';

export default function ForecastListCard({ forecast, currentObservedAt, tempUnit }) {
  const daily = (forecast?.daily || []).slice(0, 5);
  const locationToday = currentObservedAt?.split('T')[0] || daily[0]?.date || null;
  const locationTomorrow = locationToday ? addDaysIso(locationToday, 1) : null;

  return (
    <section
      aria-label="Five-day weather forecast"
      className="wq-card flex flex-col justify-between p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
            5-Day Forecast
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Local outlook ({forecast?.timezone || 'UTC'})
          </p>
        </div>
        <span className="rounded-lg border border-slate-200/80 bg-slate-100/80 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:border-white/[0.08] dark:bg-[#171c26] dark:text-slate-300">
          {forecast?.timezone_abbreviation || 'Local'}
        </span>
      </div>

      {daily.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
          5-day forecast data is unavailable.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/[0.05]">
          {daily.map((day) => {
            const { dateLabel, weekdayLabel } = formatDayAndWeekday(day.date);
            const displayWeekday =
              day.date === locationToday
                ? 'Today'
                : day.date === locationTomorrow
                  ? 'Tomorrow'
                  : weekdayLabel;

            return (
              <li
                key={day.date}
                className="grid grid-cols-[24px_minmax(70px,auto)_42px_48px_1fr] items-center gap-1.5 py-2.5 text-xs transition-colors first:pt-1.5 last:pb-1.5 sm:grid-cols-[28px_minmax(78px,auto)_44px_52px_1fr] sm:gap-2"
              >
                <WeatherIcon
                  weatherCode={day.weather_code}
                  isDay
                  className="h-5 w-5 text-sky-500 dark:text-cyan-400"
                  label={day.condition}
                />

                <div className="font-mono text-sm tabular-nums">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {formatTemp(day.temp_max_c, tempUnit, 0)}
                  </span>
                  <span className="mx-0.5 text-slate-400 dark:text-slate-600">/</span>
                  <span className="text-xs text-slate-400 dark:text-slate-500">
                    {formatTemp(day.temp_min_c, tempUnit, 0)}
                  </span>
                </div>

                <span
                  title="Precipitation probability"
                  className="rounded-full bg-sky-500/10 px-2 py-0.5 text-center text-[11px] font-medium tabular-nums text-sky-600 dark:bg-cyan-500/10 dark:text-cyan-300"
                >
                  {day.precipitation_probability_max !== null &&
                  day.precipitation_probability_max !== undefined
                    ? `${Math.round(day.precipitation_probability_max)}%`
                    : '—'}
                </span>

                <span className="text-right font-medium tabular-nums text-slate-500 dark:text-slate-400">
                  {dateLabel}
                </span>

                <span className="truncate text-right font-medium text-slate-700 dark:text-slate-200">
                  {displayWeekday}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
