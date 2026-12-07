import {
  CloudRain,
  Compass,
  Droplets,
  Gauge,
  Sunrise,
  Sunset,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  computeSolarProgress,
  formatClockTime,
  formatCompassDirection,
  formatTemp,
  getUvCategory,
} from '../utils/weather';

const WIND_BAR_FACTORS = [0.45, 0.72, 0.55, 0.9, 0.68, 1.0, 0.76, 0.52, 0.84, 0.62, 0.78, 0.48];

export default function TodayHighlightsPanel({ current, todayForecast, tempUnit }) {
  const uvMax = todayForecast?.uv_index_max;
  const uvMeta = getUvCategory(uvMax);

  const solarProgress = computeSolarProgress(
    current?.observed_at,
    todayForecast?.sunrise,
    todayForecast?.sunset
  );
  const arcAngle = solarProgress !== null ? Math.PI * (1 - solarProgress) : Math.PI * 0.5;
  const sunX = 100 + 70 * Math.cos(arcAngle);
  const sunY = 92 - 70 * Math.sin(arcAngle);

  const windSpeed = current?.wind_speed_kmh;
  const humidity = current?.humidity_percent;
  const humidityHint =
    humidity === null || humidity === undefined
      ? 'Humidity unavailable'
      : humidity < 30
        ? 'Air is relatively dry'
        : humidity <= 65
          ? 'Comfortable moisture level'
          : 'High moisture in the air';

  const feelsDiff =
    current?.feels_like_c !== null &&
    current?.feels_like_c !== undefined &&
    current?.temperature_c !== null &&
    current?.temperature_c !== undefined
      ? current.feels_like_c - current.temperature_c
      : null;

  const feelsHint =
    feelsDiff === null
      ? 'Apparent temperature'
      : feelsDiff >= 2
        ? 'Humidity & warmth make it feel warmer'
        : feelsDiff <= -2
          ? 'Wind chill makes it feel cooler'
          : 'Similar to actual air temperature';

  return (
    <section
      aria-label="Today's weather highlights"
      className="flex h-full flex-col justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90"
    >
      {/* Top Row: Wind Status, UV Index Gauge, Sunrise & Sunset Arc */}
      <div className="grid gap-3 md:grid-cols-3">
        {/* Wind Status */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/70">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Wind Status</span>
            <Wind className="h-4 w-4 text-sky-500" aria-hidden="true" />
          </div>

          {/* Wave & Equalizer Bars */}
          <div className="my-3 flex h-12 items-end gap-1" aria-hidden="true">
            {WIND_BAR_FACTORS.map((factor, idx) => {
              const barHeight = Math.max(20, Math.round(factor * 100));
              const isPeak = idx === 5;
              return (
                <div
                  key={idx}
                  style={{ height: `${barHeight}%` }}
                  className={`flex-1 rounded-full ${
                    isPeak
                      ? 'bg-sky-500'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                />
              );
            })}
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xl font-bold text-slate-900 dark:text-white">
                {windSpeed !== null && windSpeed !== undefined ? `${windSpeed.toFixed(1)}` : '—'}
                <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  km/h
                </span>
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {formatClockTime(current?.observed_at)}
              </span>
            </div>
            <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
              <Compass className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
              {formatCompassDirection(current?.wind_direction_deg)}
            </p>
          </div>
        </div>

        {/* UV Index Gauge */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/70">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>UV Index</span>
            <span className={`font-semibold ${uvMeta.textClass}`}>{uvMeta.label}</span>
          </div>

          <div className="my-2 flex flex-col items-center">
            <svg viewBox="0 0 200 110" className="h-20 w-40" aria-hidden="true">
              <defs>
                <linearGradient id="uvGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="50%" stopColor="#34d399" />
                  <stop offset="80%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#f43f5e" />
                </linearGradient>
              </defs>
              <path
                d="M 25 95 A 75 75 0 0 1 175 95"
                fill="none"
                stroke="currentColor"
                strokeWidth="12"
                strokeLinecap="round"
                className="text-slate-200 dark:text-slate-800"
              />
              <path
                d="M 25 95 A 75 75 0 0 1 175 95"
                fill="none"
                stroke="url(#uvGaugeGrad)"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray="235.6"
                strokeDashoffset={235.6 * (1 - uvMeta.ratio)}
              />
              <text x="20" y="108" className="fill-slate-400 text-[10px]">0</text>
              <text x="95" y="14" className="fill-slate-400 text-[10px]">6</text>
              <text x="172" y="108" className="fill-slate-400 text-[10px]">12</text>
            </svg>
            <p className="-mt-2 text-2xl font-bold text-slate-900 dark:text-white">
              {uvMax !== null && uvMax !== undefined ? uvMax.toFixed(2) : '—'}
              <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                UV
              </span>
            </p>
          </div>
        </div>

        {/* Sunrise & Sunset Arc */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/70">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Sunrise &amp; Sunset</span>
            <span className="text-[11px] text-amber-500">
              {solarProgress !== null ? `${Math.round(solarProgress * 100)}% daylight` : 'Solar arc'}
            </span>
          </div>

          <div className="my-1 flex justify-center">
            <svg viewBox="0 0 200 105" className="h-20 w-44" aria-hidden="true">
              <path
                d="M 30 92 A 70 70 0 0 1 170 92"
                fill="none"
                stroke="#f59e0b"
                strokeOpacity="0.45"
                strokeWidth="2.5"
                strokeDasharray="5 5"
              />
              <line
                x1="20"
                y1="92"
                x2="180"
                y2="92"
                stroke="currentColor"
                strokeWidth="1"
                className="text-slate-300 dark:text-slate-700"
              />
              {solarProgress !== null && (
                <>
                  <circle cx={sunX} cy={sunY} r="10" fill="#fbbf24" fillOpacity="0.25" />
                  <circle cx={sunX} cy={sunY} r="5" fill="#f59e0b" />
                </>
              )}
            </svg>
          </div>

          <div className="flex items-center justify-between text-xs">
            <div>
              <p className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <Sunrise className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                Sunrise
              </p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                {formatClockTime(todayForecast?.sunrise)}
              </p>
            </div>
            <div className="text-right">
              <p className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <Sunset className="h-3.5 w-3.5 text-orange-500" aria-hidden="true" />
                Sunset
              </p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                {formatClockTime(todayForecast?.sunset)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Humidity, Pressure & Rain, Feels Like */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/70">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Humidity</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-2xl font-bold text-slate-900 dark:text-white">
              {humidity !== null && humidity !== undefined ? `${Math.round(humidity)}%` : '—'}
            </p>
            <div className="flex items-center gap-1.5 text-right text-[11px] text-slate-500 dark:text-slate-400">
              <Droplets className="h-3.5 w-3.5 shrink-0 text-sky-500" aria-hidden="true" />
              <span>{humidityHint}</span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/70">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pressure &amp; Rain
          </p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-2xl font-bold text-slate-900 dark:text-white">
              {current?.pressure_hpa !== null && current?.pressure_hpa !== undefined
                ? `${Math.round(current.pressure_hpa)}`
                : '—'}
              <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                hPa
              </span>
            </p>
            <div className="flex flex-col items-end text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400">
                <CloudRain className="h-3.5 w-3.5" aria-hidden="true" />
                {current?.precipitation_mm !== null && current?.precipitation_mm !== undefined
                  ? `${current.precipitation_mm.toFixed(1)} mm`
                  : '0.0 mm'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Gauge className="h-3 w-3" aria-hidden="true" />
                Sea level
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/70">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Feels Like</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-2xl font-bold text-slate-900 dark:text-white">
              <Thermometer className="h-5 w-5 text-orange-500" aria-hidden="true" />
              {formatTemp(current?.feels_like_c, tempUnit, 0)}
            </p>
            <span className="text-right text-[11px] text-slate-500 dark:text-slate-400">
              {feelsHint}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
