import { useMemo, useState } from 'react';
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

function ChartTooltip({ active, payload, label, unit }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <p className="mb-1 font-semibold text-slate-900 dark:text-slate-100">{label}</p>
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
          <p key={entry.dataKey} className="flex items-center justify-between gap-4 py-0.5">
            <span style={{ color: entry.color }} className="font-medium">
              {entry.name}:
            </span>
            <span className="font-mono text-slate-800 dark:text-slate-200">
              {val === null || val === undefined ? '—' : `${Number(val).toFixed(1)}${suffix}`}
            </span>
          </p>
        );
      })}
    </div>
  );
}

export function OverviewHourlyCharts({ hourly = [], unit = 'C', theme = 'dark' }) {
  const [horizonHours, setHorizonHours] = useState(24);

  const chartData = useMemo(() => {
    return hourly.slice(0, horizonHours).map((item) => {
      const datePart = item.time?.split('T')[0]?.slice(5) || '';
      const hourPart = formatHourLabel(item.time);
      return {
        label: horizonHours > 24 ? `${datePart} ${hourPart}` : hourPart,
        temp: convertTemp(item.temperature_c, unit),
        precipMm: item.precipitation_mm ?? 0,
        precipProb: item.precipitation_probability ?? 0,
      };
    });
  }, [hourly, horizonHours, unit]);

  const gridStroke = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tickFill = theme === 'dark' ? '#94a3b8' : '#64748b';

  return (
    <section className="flex h-full flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Hourly Rain &amp; Temperature Chart
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Interactive forecast curves in local location time
          </p>
        </div>
        <div
          role="group"
          aria-label="Hourly forecast horizon"
          className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800"
        >
          {[
            { label: '24h', hours: 24 },
            { label: '48h', hours: 48 },
            { label: '5 Days', hours: 120 },
          ].map((opt) => (
            <button
              key={opt.hours}
              type="button"
              onClick={() => setHorizonHours(opt.hours)}
              className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                horizonHours === opt.hours
                  ? 'bg-white text-sky-600 shadow-sm dark:bg-slate-900 dark:text-sky-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {chartData.length === 0 ? (
        <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Hourly forecast data is unavailable for this location.
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Temperature (°{unit})
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="tempFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickFill, fontSize: 11 }}
                    minTickGap={24}
                  />
                  <YAxis
                    tick={{ fill: tickFill, fontSize: 11 }}
                    unit={`°${unit}`}
                    domain={['auto', 'auto']}
                  />
                  <Tooltip content={<ChartTooltip unit={unit} />} />
                  <Area
                    type="monotone"
                    dataKey="temp"
                    name={`Temperature`}
                    stroke="#0ea5e9"
                    strokeWidth={2.2}
                    fill="url(#tempFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Precipitation (mm) &amp; Probability (%)
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickFill, fontSize: 11 }}
                    minTickGap={24}
                  />
                  <YAxis yAxisId="left" tick={{ fill: tickFill, fontSize: 11 }} unit=" mm" />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fill: tickFill, fontSize: 11 }}
                    domain={[0, 100]}
                    unit="%"
                  />
                  <Tooltip content={<ChartTooltip unit={unit} />} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    yAxisId="left"
                    dataKey="precipMm"
                    name="Precipitation"
                    fill="#38bdf8"
                    radius={[4, 4, 0, 0]}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="precipProb"
                    name="Rain Probability"
                    stroke="#818cf8"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function HistoricalTrendCharts({ daily = [], unit = 'C', theme = 'dark' }) {
  const chartData = useMemo(() => {
    return daily.map((item) => ({
      label: formatShortDate(item.date),
      tempMax: convertTemp(item.temp_max_c, unit),
      tempMean: convertTemp(item.temp_mean_c, unit),
      tempMin: convertTemp(item.temp_min_c, unit),
      precipMm: item.precipitation_sum_mm ?? 0,
    }));
  }, [daily, unit]);

  const gridStroke = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tickFill = theme === 'dark' ? '#94a3b8' : '#64748b';

  if (chartData.length === 0) return null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
          Daily Temperature Range (°{unit})
        </h3>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="label" tick={{ fill: tickFill, fontSize: 11 }} minTickGap={20} />
              <YAxis tick={{ fill: tickFill, fontSize: 11 }} unit={`°${unit}`} />
              <Tooltip content={<ChartTooltip unit={unit} />} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line
                type="monotone"
                dataKey="tempMax"
                name="Max Temp"
                stroke="#f97316"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="tempMean"
                name="Mean Temp"
                stroke="#0ea5e9"
                strokeWidth={2.2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="tempMin"
                name="Min Temp"
                stroke="#6366f1"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
          Daily Precipitation Sum (mm)
        </h3>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="label" tick={{ fill: tickFill, fontSize: 11 }} minTickGap={20} />
              <YAxis tick={{ fill: tickFill, fontSize: 11 }} unit=" mm" />
              <Tooltip content={<ChartTooltip unit={unit} />} />
              <Bar
                dataKey="precipMm"
                name="Precipitation"
                fill="#0284c7"
                radius={[4, 4, 0, 0]}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
