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
  formatClockTime,
  formatCompassDirection,
  formatTemp,
  getSolarState,
  getUvCategory,
} from '../utils/weather';

function WindCompassDial({ degrees }) {
  const hasDeg = degrees !== null && degrees !== undefined && !Number.isNaN(Number(degrees));
  const rotation = hasDeg ? Number(degrees) : 0;

  return (
    <div
      className="relative flex h-16 w-16 items-center justify-center rounded-full border border-slate-200/80 bg-white/70 dark:border-white/[0.08] dark:bg-[#12161f]"
      aria-hidden="true"
    >
      <span className="absolute top-1 text-[9px] font-semibold text-slate-400">N</span>
      <span className="absolute bottom-1 text-[9px] font-semibold text-slate-400">S</span>
      <span className="absolute left-1.5 text-[9px] font-semibold text-slate-400">W</span>
      <span className="absolute right-1.5 text-[9px] font-semibold text-slate-400">E</span>
      {hasDeg ? (
        <svg
          viewBox="0 0 32 32"
          className="h-8 w-8 transition-transform duration-300"
          style={{ transform: `rotate(${rotation}deg)` }}
        >
          <polygon points="16,4 20,17 16,14 12,17" fill="#38bdf8" />
          <polygon points="16,28 19,17 16,19 13,17" fill="#64748b" />
        </svg>
      ) : (
        <Compass className="h-5 w-5 text-slate-400" />
      )}
    </div>
  );
}

export default function TodayHighlightsPanel({ current, todayForecast, tempUnit }) {
  const uvMax = todayForecast?.uv_index_max;
  const uvMeta = getUvCategory(uvMax);

  const solarState = getSolarState(
    current?.observed_at,
    todayForecast?.sunrise,
    todayForecast?.sunset
  );
  const showSunDot = solarState.status === 'daylight' && solarState.progress !== null;
  const arcAngle = showSunDot ? Math.PI * (1 - solarState.progress) : 0;
  const sunX = 100 + 70 * Math.cos(arcAngle);
  const sunY = 92 - 70 * Math.sin(arcAngle);

  const windSpeed = current?.wind_speed_kmh;
  const humidity = current?.humidity_percent;
  const humidityHint =
    humidity === null || humidity === undefined
      ? 'Observation unavailable'
      : humidity < 30
        ? 'Dry air conditions'
        : humidity <= 65
          ? 'Comfortable moisture'
          : 'High atmospheric moisture';

  const feelsDiff =
    current?.feels_like_c !== null &&
    current?.feels_like_c !== undefined &&
    current?.temperature_c !== null &&
    current?.temperature_c !== undefined
      ? current.feels_like_c - current.temperature_c
      : null;

  const feelsHint =
    feelsDiff === null
      ? 'Observation unavailable'
      : feelsDiff >= 2
        ? 'Feels warmer than air temp'
        : feelsDiff <= -2
          ? 'Wind makes it feel cooler'
          : 'Matches actual air temp';

  const hasPressure = current?.pressure_hpa !== null && current?.pressure_hpa !== undefined;
  const hasPrecip = current?.precipitation_mm !== null && current?.precipitation_mm !== undefined;

  return (
    <section
      aria-label="Today's weather highlights"
      className="wq-card flex flex-col gap-3.5 p-4 sm:p-5"
    >
      {/* Upper Compact Row: Wind Observation, Daily Max UV, Sunrise & Sunset */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {/* Wind Observation (current speed + directional compass, no simulated trend) */}
        <div className="wq-card-subtle flex flex-col justify-between p-4 hover:border-sky-500/30 dark:hover:border-white/15">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Wind</span>
            <Wind className="h-4 w-4 text-sky-500 dark:text-cyan-400" aria-hidden="true" />
          </div>

          <div className="my-2.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                {windSpeed !== null && windSpeed !== undefined ? windSpeed.toFixed(1) : '—'}
                <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  km/h
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {formatCompassDirection(current?.wind_direction_deg)}
              </p>
            </div>
            <WindCompassDial degrees={current?.wind_direction_deg} />
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Observed at {formatClockTime(current?.observed_at)}
          </p>
        </div>

        {/* Daily Max UV Gauge */}
        <div className="wq-card-subtle flex flex-col justify-between p-4 hover:border-sky-500/30 dark:hover:border-white/15">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Daily Max UV</span>
            <span className={`font-semibold ${uvMeta.textClass}`}>{uvMeta.label}</span>
          </div>

          <div className="my-1 flex flex-col items-center">
            <svg viewBox="0 0 200 105" className="h-[74px] w-36" aria-hidden="true">
              <defs>
                <linearGradient id="uvGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="50%" stopColor="#34d399" />
                  <stop offset="80%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#f43f5e" />
                </linearGradient>
              </defs>
              <path
                d="M 25 92 A 75 75 0 0 1 175 92"
                fill="none"
                stroke="currentColor"
                strokeWidth="12"
                strokeLinecap="round"
                className="text-slate-200 dark:text-slate-800"
              />
              <path
                d="M 25 92 A 75 75 0 0 1 175 92"
                fill="none"
                stroke="url(#uvGaugeGrad)"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray="235.6"
                strokeDashoffset={235.6 * (1 - uvMeta.ratio)}
              />
              <text x="19" y="104" className="fill-slate-400 text-[10px]">0</text>
              <text x="95" y="12" className="fill-slate-400 text-[10px]">6</text>
              <text x="172" y="104" className="fill-slate-400 text-[10px]">12</text>
            </svg>
            <p className="-mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
              {uvMax !== null && uvMax !== undefined ? uvMax.toFixed(2) : '—'}
              <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                UV
              </span>
            </p>
          </div>

          <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
            Today&apos;s forecast peak ({uvMeta.label})
          </p>
        </div>

        {/* Sunrise & Sunset Solar Arc (Sun marker rendered only during daylight) */}
        <div className="wq-card-subtle flex flex-col justify-between p-4 hover:border-sky-500/30 dark:hover:border-white/15">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Sunrise &amp; Sunset</span>
            <span className="text-[11px] font-medium text-amber-500 dark:text-amber-400">
              {solarState.label}
            </span>
          </div>

          <div className="my-1 flex justify-center">
            <svg viewBox="0 0 200 102" className="h-[72px] w-40" aria-hidden="true">
              <path
                d="M 30 90 A 70 70 0 0 1 170 90"
                fill="none"
                stroke="#f59e0b"
                strokeOpacity="0.4"
                strokeWidth="2.5"
                strokeDasharray="5 5"
              />
              <line
                x1="20"
                y1="90"
                x2="180"
                y2="90"
                stroke="currentColor"
                strokeWidth="1"
                className="text-slate-300 dark:text-slate-700"
              />
              {showSunDot && (
                <>
                  <circle cx={sunX} cy={sunY} r="9" fill="#fbbf24" fillOpacity="0.28" />
                  <circle cx={sunX} cy={sunY} r="4.5" fill="#f59e0b" />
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
              <p className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatClockTime(todayForecast?.sunrise)}
              </p>
            </div>
            <div className="text-right">
              <p className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <Sunset className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                Sunset
              </p>
              <p className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatClockTime(todayForecast?.sunset)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Shorter Lower Row: Humidity, Pressure & Rain, Feels Like */}
      <div className="grid gap-3.5 sm:grid-cols-3">
        <div className="wq-card-subtle flex flex-col justify-between p-3.5 hover:border-sky-500/30 dark:hover:border-white/15">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Humidity</p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <p className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {humidity !== null && humidity !== undefined ? `${Math.round(humidity)}%` : '—'}
            </p>
            <div className="flex items-center gap-1.5 text-right text-[11px] text-slate-500 dark:text-slate-400">
              <Droplets className="h-3.5 w-3.5 shrink-0 text-sky-500 dark:text-cyan-400" aria-hidden="true" />
              <span>{humidityHint}</span>
            </div>
          </div>
        </div>

        <div className="wq-card-subtle flex flex-col justify-between p-3.5 hover:border-sky-500/30 dark:hover:border-white/15">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pressure &amp; Rain
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <p className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {hasPressure ? Math.round(current.pressure_hpa) : '—'}
              {hasPressure && (
                <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  hPa
                </span>
              )}
            </p>
            <div className="flex flex-col items-end text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 font-medium tabular-nums text-sky-600 dark:text-cyan-300">
                <CloudRain className="h-3.5 w-3.5" aria-hidden="true" />
                {hasPrecip ? `${current.precipitation_mm.toFixed(1)} mm` : '—'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Gauge className="h-3 w-3" aria-hidden="true" />
                Sea level
              </span>
            </div>
          </div>
        </div>

        <div className="wq-card-subtle flex flex-col justify-between p-3.5 hover:border-sky-500/30 dark:hover:border-white/15">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Feels Like</p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              <Thermometer className="h-5 w-5 text-amber-400" aria-hidden="true" />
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
