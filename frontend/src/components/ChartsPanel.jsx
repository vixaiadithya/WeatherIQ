import { useMemo, useState } from 'react';
import { CloudRain, Droplets } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { convertTemp, formatHourLabel, formatShortDate } from '../utils/weather';

function ChartTooltip({ active, payload, label, unit, timezoneLabel }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 text-xs shadow-xl backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#0b1220]/95">
      <div className="mb-1.5 border-b border-slate-100 pb-1 dark:border-white/[0.08]">
        <p className="font-semibold text-slate-900 dark:text-slate-100">{label}</p>
        {timezoneLabel && (
          <p className="text-[10px] text-slate-500 dark:text-slate-400">{timezoneLabel}</p>
        )}
      </div>
      <div className="space-y-1">
        {payload.map((entry) => {
          const val = entry.value;
          const suffix =
            entry.dataKey.includes('temp') || entry.name.includes('Temp')
              ? `°${unit}`
              : entry.dataKey.includes('prob')
                ? '%'
                : entry.dataKey.includes('precip')
                  ? ' mm'
                  : '';
          return (
            <div key={entry.dataKey} className="flex items-center justify-between gap-5">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: entry.color }}
                />
                {entry.name}
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {val === null || val === undefined ? '—' : `${Number(val).toFixed(1)}${suffix}`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function OverviewHourlyCharts({
  hourly = [],
  unit = 'C',
  theme = 'dark',
  timezone = 'UTC',
  timezoneAbbreviation = 'Local',
}) {
  const [horizonHours, setHorizonHours] = useState(24);

  const { chartData, hasValidTemp, hasValidPrecip, allZeroPrecip } = useMemo(() => {
    const sliced = hourly.slice(0, horizonHours);
    const mapped = sliced.map((item) => {
      const datePart = item.time?.split('T')[0]?.slice(5) || '';
      const hourPart = formatHourLabel(item.time);
      const tempVal = convertTemp(item.temperature_c, unit);
      const precipVal =
        item.precipitation_mm !== null && item.precipitation_mm !== undefined
          ? item.precipitation_mm
          : null;
      const probVal =
        item.precipitation_probability !== null && item.precipitation_probability !== undefined
          ? item.precipitation_probability
          : null;

      return {
        label: horizonHours > 24 ? `${datePart} ${hourPart}` : hourPart,
        temp: tempVal,
        precipMm: precipVal,
        precipProb: probVal,
      };
    });

    const validTemp = mapped.some((point) => point.temp !== null);
    const validPrecip = mapped.some(
      (point) => point.precipMm !== null || point.precipProb !== null
    );
    const nonZeroPrecip = mapped.some(
      (point) => (point.precipMm ?? 0) > 0 || (point.precipProb ?? 0) > 0
    );

    return {
      chartData: mapped,
      hasValidTemp: validTemp,
      hasValidPrecip: validPrecip,
      allZeroPrecip: validPrecip && !nonZeroPrecip,
    };
  }, [hourly, horizonHours, unit]);

  const gridStroke = theme === 'dark' ? 'rgba(148, 163, 184, 0.14)' : '#e2e8f0';
  const tickFill = theme === 'dark' ? '#94a3b8' : '#64748b';
  const tzLabel = `${timezone} (${timezoneAbbreviation || 'Local'})`;

  return (
    <section className="wq-card flex h-full flex-col justify-between p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
            Hourly Rain &amp; Temperature Analytics
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Local time: {tzLabel} · Temperature in °{unit}
          </p>
        </div>
        <div
          role="group"
          aria-label="Hourly forecast horizon"
          className="inline-flex rounded-full border border-slate-200/80 bg-slate-100/80 p-1 dark:border-white/[0.08] dark:bg-[#080e1b]"
        >
          {[
            { label: '24h', hours: 24 },
            { label: '48h', hours: 48 },
            { label: '5 Days', hours: 120 },
          ].map((opt) => {
            const active = horizonHours === opt.hours;
            return (
              <button
                key={opt.hours}
                type="button"
                aria-pressed={active}
                onClick={() => setHorizonHours(opt.hours)}
                className={`min-h-[30px] rounded-full px-3.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                  active
                    ? 'bg-sky-600 text-white shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300 dark:ring-1 dark:ring-cyan-400/35'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {chartData.length === 0 ? (
        <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Hourly forecast data is unavailable for this location.
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Hourly Temperature Chart */}
          <div className="min-w-0">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Temperature (°{unit})
            </h3>
            {!hasValidTemp ? (
              <div className="wq-card-subtle flex h-64 items-center justify-center p-4 text-center text-sm text-slate-500 dark:text-slate-400">
                Hourly temperature data is unavailable for this period.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="tempFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: tickFill, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      interval="preserveStartEnd"
                      minTickGap={34}
                    />
                    <YAxis
                      tick={{ fill: tickFill, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      unit={`°${unit}`}
                      domain={['auto', 'auto']}
                    />
                    <Tooltip content={<ChartTooltip unit={unit} timezoneLabel={tzLabel} />} />
                    <Area
                      type="monotone"
                      dataKey="temp"
                      name="Temperature"
                      stroke="#38bdf8"
                      strokeWidth={2.4}
                      fill="url(#tempFill)"
                      connectNulls={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Hourly Precipitation & Probability Chart */}
          <div className="min-w-0">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Precipitation (mm) &amp; Probability (%)
            </h3>
            {!hasValidPrecip ? (
              <div className="wq-card-subtle flex h-64 flex-col items-center justify-center gap-2 p-4 text-center">
                <CloudRain className="h-6 w-6 text-slate-400" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  Precipitation forecast data unavailable
                </p>
              </div>
            ) : allZeroPrecip ? (
              <div className="wq-card-subtle flex h-64 flex-col items-center justify-center gap-2 p-6 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-500/10 text-sky-600 dark:text-cyan-300">
                  <Droplets className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No precipitation forecast in this period
                </p>
                <p className="max-w-xs text-xs text-slate-500 dark:text-slate-400">
                  Expected rainfall is 0.0 mm (0% probability) across the selected {chartData.length}-hour window.
                </p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: tickFill, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      interval="preserveStartEnd"
                      minTickGap={34}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fill: tickFill, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      unit=" mm"
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tick={{ fill: tickFill, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      domain={[0, 100]}
                      unit="%"
                    />
                    <Tooltip content={<ChartTooltip unit={unit} timezoneLabel={tzLabel} />} />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                    <Bar
                      yAxisId="left"
                      dataKey="precipMm"
                      name="Precipitation"
                      fill="#22d3ee"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={18}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="precipProb"
                      name="Rain Probability"
                      stroke="#a78bfa"
                      strokeWidth={2.2}
                      dot={false}
                      connectNulls={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export function HistoricalTrendCharts({ daily = [], unit = 'C', theme = 'dark' }) {
  const { chartData, hasValidPrecip, allZeroPrecip } = useMemo(() => {
    const mapped = daily.map((item) => {
      const precipVal =
        item.precipitation_sum_mm !== null && item.precipitation_sum_mm !== undefined
          ? item.precipitation_sum_mm
          : null;
      return {
        label: formatShortDate(item.date),
        tempMax: convertTemp(item.temp_max_c, unit),
        tempMean: convertTemp(item.temp_mean_c, unit),
        tempMin: convertTemp(item.temp_min_c, unit),
        precipMm: precipVal,
      };
    });
    const validPrecip = mapped.some((point) => point.precipMm !== null);
    const nonZeroPrecip = mapped.some((point) => (point.precipMm ?? 0) > 0);
    return {
      chartData: mapped,
      hasValidPrecip: validPrecip,
      allZeroPrecip: validPrecip && !nonZeroPrecip,
    };
  }, [daily, unit]);

  const gridStroke = theme === 'dark' ? 'rgba(148, 163, 184, 0.14)' : '#e2e8f0';
  const tickFill = theme === 'dark' ? '#94a3b8' : '#64748b';

  if (chartData.length === 0) return null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="wq-card min-w-0 p-6">
        <div className="mb-5 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
              Daily Temperature Range
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Daily maximum, mean, and minimum temperatures (°{unit})
            </p>
          </div>
          <span className="rounded-full border border-slate-200/80 bg-slate-100/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300">
            °{unit}
          </span>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
              <XAxis
                dataKey="label"
                tick={{ fill: tickFill, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                minTickGap={28}
              />
              <YAxis
                tick={{ fill: tickFill, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                unit={`°${unit}`}
                domain={['auto', 'auto']}
              />
              <Tooltip content={<ChartTooltip unit={unit} />} />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
              <Line
                type="monotone"
                dataKey="tempMax"
                name="Max Temp"
                stroke="#f59e0b"
                strokeWidth={2.2}
                dot={false}
                connectNulls={false}
                activeDot={{ r: 4 }}
              />
              <Line
                type="monotone"
                dataKey="tempMean"
                name="Mean Temp"
                stroke="#38bdf8"
                strokeWidth={2.5}
                dot={false}
                connectNulls={false}
                activeDot={{ r: 4 }}
              />
              <Line
                type="monotone"
                dataKey="tempMin"
                name="Min Temp"
                stroke="#a78bfa"
                strokeWidth={2.2}
                dot={false}
                connectNulls={false}
                activeDot={{ r: 4 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="wq-card min-w-0 p-6">
        <div className="mb-5 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
              Daily Precipitation Volume
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Total daily rainfall &amp; water equivalent (mm)
            </p>
          </div>
          <span className="rounded-full border border-slate-200/80 bg-slate-100/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300">
            mm
          </span>
        </div>

        {!hasValidPrecip ? (
          <div className="wq-card-subtle flex h-72 flex-col items-center justify-center gap-2 p-6 text-center">
            <CloudRain className="h-6 w-6 text-slate-400" aria-hidden="true" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Precipitation data is unavailable for this date range.
            </p>
          </div>
        ) : allZeroPrecip ? (
          <div className="wq-card-subtle flex h-72 flex-col items-center justify-center gap-2 p-6 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-500/10 text-sky-600 dark:text-cyan-300">
              <Droplets className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              No precipitation recorded in this period
            </p>
            <p className="max-w-xs text-xs text-slate-500 dark:text-slate-400">
              Total precipitation was 0.0 mm across all {chartData.length} observed days.
            </p>
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="histPrecipGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#0284c7" stopOpacity={0.55} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={28}
                />
                <YAxis
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  unit=" mm"
                />
                <Tooltip content={<ChartTooltip unit={unit} />} />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                <Bar
                  dataKey="precipMm"
                  name="Precipitation"
                  fill="url(#histPrecipGrad)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={28}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
