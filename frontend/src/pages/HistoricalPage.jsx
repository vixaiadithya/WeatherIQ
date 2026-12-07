import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BookmarkPlus,
  Calendar,
  CloudRain,
  Info,
  Loader2,
  RefreshCw,
  Thermometer,
} from 'lucide-react';
import LocationSearchBar from '../components/LocationSearchBar';
import SaveRecordModal from '../components/SaveRecordModal';
import WeatherIcon from '../components/WeatherIcon';
import { HistoricalTrendCharts } from '../components/ChartsPanel';
import {
  createWeatherRecord,
  fetchHistoricalWeather,
  isRequestCanceled,
} from '../services/api';
import {
  HISTORICAL_MIN_DATE,
  formatShortDate,
  formatTemp,
  getDaysAgoIso,
  getUtcTodayIso,
  validateHistoricalDates,
} from '../utils/weather';

export default function HistoricalPage({
  activeLocation,
  onLocationChange,
  tempUnit,
  theme,
  onRecordSaved,
  onNotify,
}) {
  const [startDate, setStartDate] = useState(() => getDaysAgoIso(12));
  const [endDate, setEndDate] = useState(() => getDaysAgoIso(5));
  const [submittedRange, setSubmittedRange] = useState(() => ({
    start: getDaysAgoIso(12),
    end: getDaysAgoIso(5),
  }));
  const [validationError, setValidationError] = useState(null);
  const [historicalData, setHistoricalData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadHistorical() {
      setLoading(true);
      setApiError(null);
      try {
        const data = await fetchHistoricalWeather(
          activeLocation.latitude,
          activeLocation.longitude,
          submittedRange.start,
          submittedRange.end,
          { signal: controller.signal }
        );
        setHistoricalData(data);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        setHistoricalData(null);
        setApiError(err.message);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadHistorical();
    return () => controller.abort();
  }, [
    activeLocation.latitude,
    activeLocation.longitude,
    submittedRange.start,
    submittedRange.end,
    refreshToken,
  ]);

  const handleSubmit = useCallback(
    (event) => {
      event.preventDefault();
      const err = validateHistoricalDates(startDate, endDate);
      if (err) {
        setValidationError(err);
        return;
      }
      setValidationError(null);
      setSubmittedRange({ start: startDate, end: endDate });
      setRefreshToken((n) => n + 1);
    },
    [startDate, endDate]
  );

  function applyPreset(daysSpan) {
    const end = getDaysAgoIso(5);
    const start = getDaysAgoIso(5 + daysSpan);
    setStartDate(start);
    setEndDate(end);
    setValidationError(null);
    setSubmittedRange({ start, end });
  }

  const summaries = useMemo(() => {
    const daily = historicalData?.daily || [];
    const mins = daily.map((d) => d.temp_min_c).filter((v) => v !== null && v !== undefined);
    const maxs = daily.map((d) => d.temp_max_c).filter((v) => v !== null && v !== undefined);
    const means = daily.map((d) => d.temp_mean_c).filter((v) => v !== null && v !== undefined);
    const precips = daily
      .map((d) => d.precipitation_sum_mm)
      .filter((v) => v !== null && v !== undefined);

    return {
      minTemp: mins.length ? Math.min(...mins) : null,
      maxTemp: maxs.length ? Math.max(...maxs) : null,
      avgTemp: means.length ? means.reduce((a, b) => a + b, 0) / means.length : null,
      totalPrecip: precips.length ? precips.reduce((a, b) => a + b, 0) : null,
    };
  }, [historicalData]);

  async function handleSaveHistorical({ notes, locationConsent }) {
    setSaving(true);
    try {
      const created = await createWeatherRecord({
        location_name: activeLocation.locationName,
        latitude: activeLocation.latitude,
        longitude: activeLocation.longitude,
        resolved_name: activeLocation.resolvedName,
        country: activeLocation.country,
        query_type: 'historical',
        start_date: submittedRange.start,
        end_date: submittedRange.end,
        notes,
        is_precise_location: Boolean(activeLocation.isPreciseLocation),
        location_consent: locationConsent,
      });
      setSaveModalOpen(false);
      onRecordSaved(created);
      onNotify({
        type: 'success',
        title: 'Historical Record Saved',
        message: `Saved historical reanalysis (${submittedRange.start} to ${submittedRange.end}) for ${created.resolved_name || created.location_name}.`,
      });
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Save Failed',
        message: err.message,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Reanalysis Distinction */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
            <Archive className="h-3.5 w-3.5" />
            Historical ERA5 Reanalysis (Not a Forecast)
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Historical Weather Analysis
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Analyze past temperatures and rainfall from Open-Meteo&apos;s ERA5 archive (1940–present,
            with a typical 2–5 day publication lag).
          </p>
        </div>

        <button
          type="button"
          disabled={loading || !historicalData}
          onClick={() => setSaveModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-sky-500 disabled:opacity-50"
        >
          <BookmarkPlus className="h-4 w-4" />
          Save Historical Query
        </button>
      </div>

      {/* Controls Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4">
          <LocationSearchBar
            showGeolocation={false}
            onSelectLocation={onLocationChange}
            placeholder="Search a city, postal code, or 'lat, lon' to analyze historical weather..."
          />
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Active Location:{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {activeLocation.resolvedName || activeLocation.locationName}
            </span>{' '}
            ({activeLocation.latitude.toFixed(4)}, {activeLocation.longitude.toFixed(4)})
          </p>
        </div>

        <form onSubmit={handleSubmit} className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 lg:grid-cols-12 lg:items-end dark:border-slate-800">
          <div className="lg:col-span-3">
            <label
              htmlFor="hist-start-date"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Start Date
            </label>
            <div className="relative mt-1.5">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="hist-start-date"
                type="date"
                min={HISTORICAL_MIN_DATE}
                max={getUtcTodayIso()}
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setValidationError(null);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="hist-end-date"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              End Date
            </label>
            <div className="relative mt-1.5">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="hist-end-date"
                type="date"
                min={HISTORICAL_MIN_DATE}
                max={getUtcTodayIso()}
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setValidationError(null);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
            {[
              { label: '7 Days', span: 6 },
              { label: '14 Days', span: 13 },
              { label: '30 Days', span: 29 },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset.span)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Analyze Range
            </button>
          </div>
        </form>

        {validationError && (
          <p role="alert" className="mt-3 text-sm font-medium text-rose-600 dark:text-rose-400">
            {validationError}
          </p>
        )}
      </section>

      {/* API Error */}
      {apiError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-500/30 bg-rose-50 p-5 text-rose-900 dark:bg-rose-950/50 dark:text-rose-100"
        >
          <div>
            <h2 className="font-semibold">Historical Data Unavailable</h2>
            <p className="mt-1 text-sm opacity-90">{apiError}</p>
          </div>
          <button
            type="button"
            onClick={() => setRefreshToken((n) => n + 1)}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      )}

      {/* Historical Results */}
      {!loading && historicalData && (
        <>
          <div className="flex items-start gap-3 rounded-2xl border border-indigo-500/20 bg-indigo-50/80 px-4 py-3 text-xs text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" aria-hidden="true" />
            <div>
              <p className="font-semibold">{historicalData.data_source}</p>
              <p className="mt-0.5 opacity-90">{historicalData.archive_note}</p>
            </div>
          </div>

          {/* Summary KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Thermometer className="h-4 w-4 text-indigo-500" />
                Period Min Temp
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                {formatTemp(summaries.minTemp, tempUnit)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Thermometer className="h-4 w-4 text-orange-500" />
                Period Max Temp
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                {formatTemp(summaries.maxTemp, tempUnit)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Thermometer className="h-4 w-4 text-sky-500" />
                Average Mean Temp
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                {formatTemp(summaries.avgTemp, tempUnit)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <CloudRain className="h-4 w-4 text-cyan-500" />
                Total Precipitation
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                {summaries.totalPrecip !== null ? `${summaries.totalPrecip.toFixed(1)} mm` : '—'}
              </p>
            </div>
          </div>

          <HistoricalTrendCharts daily={historicalData.daily} unit={tempUnit} theme={theme} />

          {/* Daily Breakdown Table */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Daily Historical Observations ({historicalData.daily.length} days ·{' '}
                {historicalData.timezone})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500 dark:bg-slate-950/50 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Condition</th>
                    <th className="px-4 py-3">Min</th>
                    <th className="px-4 py-3">Mean</th>
                    <th className="px-4 py-3">Max</th>
                    <th className="px-4 py-3">Precipitation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {historicalData.daily.map((day) => (
                    <tr key={day.date} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        {formatShortDate(day.date)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
                          <WeatherIcon weatherCode={day.weather_code} isDay className="h-4 w-4 text-sky-500" />
                          {day.condition}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono">{formatTemp(day.temp_min_c, tempUnit)}</td>
                      <td className="px-4 py-3 font-mono">{formatTemp(day.temp_mean_c, tempUnit)}</td>
                      <td className="px-4 py-3 font-mono">{formatTemp(day.temp_max_c, tempUnit)}</td>
                      <td className="px-4 py-3 font-mono">
                        {day.precipitation_sum_mm !== null && day.precipitation_sum_mm !== undefined
                          ? `${day.precipitation_sum_mm.toFixed(1)} mm`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <SaveRecordModal
        open={saveModalOpen}
        title="Save Historical Weather Query"
        location={activeLocation}
        queryType="historical"
        startDate={submittedRange.start}
        endDate={submittedRange.end}
        submitting={saving}
        onClose={() => setSaveModalOpen(false)}
        onConfirm={handleSaveHistorical}
      />
    </div>
  );
}
