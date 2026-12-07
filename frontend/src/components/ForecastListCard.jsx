import WeatherIcon from './WeatherIcon';
import { convertTemp, formatDayAndWeekday, formatTemp } from '../utils/weather';

function MiniTempSparkline({ daily, tempUnit }) {
  if (!daily || daily.length < 2) return null;

  const values = daily
    .map((d) => convertTemp(d.temp_max_c, tempUnit))
    .filter((v) => v !== null);
  if (values.length < 2) return null;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const width = 92;
  const height = 34;

  const points = values.map((val, idx) => {
    const x = 6 + (idx / (values.length - 1)) * (width - 12);
    const y = height - 6 - ((val - min) / span) * (height - 12);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-9 w-24 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="miniSparkGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#facc15" />
        </linearGradient>
      </defs>
      <polyline
        fill="none"
        stroke="url(#miniSparkGrad)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points.join(' ')}
      />
      {points.map((pt, i) => {
        const [cx, cy] = pt.split(',');
        return (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={i === 1 ? '3.2' : '2.2'}
            fill={i === 1 ? '#facc15' : '#38bdf8'}
          />
        );
      })}
    </svg>
  );
}

export default function ForecastListCard({ forecast, tempUnit }) {
  const daily = forecast?.daily || [];
  const tomorrow = daily[1] || daily[0];

  return (
    <section
      aria-label="Five-day weather forecast"
      className="flex h-full flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90"
    >
      <div>
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            5-Day Forecast
          </h2>
          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            5 day · {forecast?.timezone_abbreviation || 'Local'}
          </span>
        </div>

        <ul className="space-y-2.5">
          {daily.map((day, idx) => {
            const { dateLabel, weekdayLabel } = formatDayAndWeekday(day.date);
            const displayWeekday = idx === 0 ? 'Today' : idx === 1 ? 'Tomorrow' : weekdayLabel;
            return (
              <li
                key={day.date}
                className="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
              >
                <div className="flex items-center gap-3">
                  <WeatherIcon
                    weatherCode={day.weather_code}
                    isDay
                    className="h-6 w-6 shrink-0 text-sky-500"
                    label={day.condition}
                  />
                  <div className="font-mono text-sm">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {formatTemp(day.temp_max_c, tempUnit, 0)}
                    </span>
                    <span className="text-slate-400">
                      /{formatTemp(day.temp_min_c, tempUnit, 0)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span className="hidden rounded-full bg-sky-500/10 px-2 py-0.5 font-medium text-sky-600 sm:inline dark:text-sky-400">
                    {day.precipitation_probability_max ?? 0}%
                  </span>
                  <span className="w-12 text-right font-medium">{dateLabel}</span>
                  <span className="w-20 text-right font-medium text-slate-700 dark:text-slate-200">
                    {displayWeekday}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Tomorrow Spotlight Sub-card */}
      {tomorrow && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/75">
          <div className="flex items-center gap-3">
            <WeatherIcon
              weatherCode={tomorrow.weather_code}
              isDay
              className="h-9 w-9 text-amber-400"
              label={tomorrow.condition}
            />
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {daily[1] ? 'Tomorrow' : 'Next Outlook'}
              </p>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-slate-900 dark:text-white">
                  {formatTemp(tomorrow.temp_max_c, tempUnit, 0)}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {tomorrow.condition}
                </span>
              </div>
            </div>
          </div>
          <MiniTempSparkline daily={daily} tempUnit={tempUnit} />
        </div>
      )}
    </section>
  );
}
