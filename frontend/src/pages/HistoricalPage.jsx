import { useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDownRight,
  ArrowUpRight,
  BookmarkPlus,
  Calendar,
  CloudRain,
  Info,
  Loader2,
  MapPin,
  RefreshCw,
  Thermometer,
} from 'lucide-react';
import LocationSearchBar from '../components/LocationSearchBar';
import SaveRecordModal from '../components/SaveRecordModal';
import WeatherIcon from '../components/WeatherIcon';
import { HistoricalTrendCharts } from '../components/ChartsPanel';
import { useHistoricalWeather } from '../hooks/useHistoricalWeather';
import { createWeatherRecord } from '../services/api';
import {
  HISTORICAL_MIN_DATE,
  formatShortDate,
  formatTemp,
  getDaysAgoIso,
  getUtcTodayIso,
  validateHistoricalDates,
} from '../utils/weather';

const PRESET_OPTIONS = [
  { label: '7 Days', span: 6 },
  { label: '14 Days', span: 13 },
  { label: '30 Days', span: 29 },
];

export default function HistoricalPage({
  activeLocation,
  onLocationChange,
  tempUnit,
  theme,
  onRecordSaved,
  onNotify,
}) {
  const [draftLocation, setDraftLocation] = useState(activeLocation);
  const [startDate, setStartDate] = useState(() => getDaysAgoIso(12));
  const [endDate, setEndDate] = useState(() => getDaysAgoIso(5));
  const [submittedQuery, setSubmittedQuery] = useState(() => ({
    location: activeLocation,
    startDate: getDaysAgoIso(12),
    endDate: getDaysAgoIso(5),
  }));
  const [validationError, setValidationError] = useState(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveTriggerRef = useRef(null);

  const {
    data: historicalData,
    loading,
    error: apiError,
    refresh,
  } = useHistoricalWeather(
    submittedQuery.location.latitude,
    submittedQuery.location.longitude,
    submittedQuery.startDate,
    submittedQuery.endDate
  );

  const isQueryDirty =
    Math.abs(draftLocation.latitude - submittedQuery.location.latitude) > 0.0001 ||
    Math.abs(draftLocation.longitude - submittedQuery.location.longitude) > 0.0001 ||
    startDate !== submittedQuery.startDate ||
    endDate !== submittedQuery.endDate;

  const handleSubmit = useCallback(
    (event) => {
      event.preventDefault();
      const err = validateHistoricalDates(startDate, endDate);
      if (err) {
        setValidationError(err);
        return;
      }
      setValidationError(null);
      onLocationChange(draftLocation);
      if (
        !isQueryDirty &&
        submittedQuery.startDate === startDate &&
        submittedQuery.endDate === endDate
      ) {
        refresh();
      } else {
        setSubmittedQuery({
          location: draftLocation,
          startDate,
          endDate,
        });
      }
    },
    [
      startDate,
      endDate,
      draftLocation,
      isQueryDirty,
      submittedQuery.startDate,
      submittedQuery.endDate,
      onLocationChange,
      refresh,
    ]
  );

  function applyPreset(daysSpan) {
    const end = getDaysAgoIso(5);
    const start = getDaysAgoIso(5 + daysSpan);
    setStartDate(start);
    setEndDate(end);
    setValidationError(null);
    onLocationChange(draftLocation);
    setSubmittedQuery({
      location: draftLocation,
      startDate: start,
      endDate: end,
    });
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
      dayCount: daily.length,
    };
  }, [historicalData]);

  const hasPartialCoverage = Boolean(
    historicalData?.archive_note && /lag|unavailable|do not yet have/i.test(historicalData.archive_note)
  );

  async function handleSaveHistorical({ notes, locationConsent }) {
    setSaving(true);
    try {
      const targetLoc = submittedQuery.location;
      const created = await createWeatherRecord({
        location_name: targetLoc.locationName,
        latitude: targetLoc.latitude,
        longitude: targetLoc.longitude,
        resolved_name: targetLoc.resolvedName,
        country: targetLoc.country,
        query_type: 'historical',
        start_date: submittedQuery.startDate,
        end_date: submittedQuery.endDate,
        notes,
        is_precise_location: Boolean(targetLoc.isPreciseLocation),
        location_consent: locationConsent,
      });
      setSaveModalOpen(false);
      onRecordSaved(created);
      onNotify({
        type: 'success',
        title: 'Historical Record Saved',
        message: `Saved historical reanalysis (${submittedQuery.startDate} to ${submittedQuery.endDate}) for ${created.resolved_name || created.location_name}.`,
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
      {/* Compact Page Heading */}
      <header className="space-y-1.5">
        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-700 dark:text-indigo-300">
          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Historical ERA5 Reanalysis</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          Historical Weather
        </h1>
        <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
          Inspect past temperatures and precipitation (1940–present) and save verified date ranges.
        </p>
      </header>

      {/* Single Query Form Card */}
      <section aria-label="Historical location and date selection" className="wq-card p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex-1">
              <LocationSearchBar
                showGeolocation={false}
                onSelectLocation={(loc) => {
                  setDraftLocation(loc);
                  setValidationError(null);
                }}
                placeholder="Search city, postal code, or 'lat, lon' to analyze..."
              />
            </div>

            <div className="wq-card-subtle inline-flex items-center gap-2.5 px-3.5 py-2 text-xs">
              <MapPin className="h-4 w-4 shrink-0 text-sky-500 dark:text-cyan-300" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {draftLocation.resolvedName || draftLocation.locationName}
                  {draftLocation.country ? `, ${draftLocation.country}` : ''}
                </p>
                <p className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {draftLocation.latitude.toFixed(4)}, {draftLocation.longitude.toFixed(4)}
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-4 border-t border-slate-200/70 pt-5 md:grid-cols-12 md:items-end dark:border-white/[0.06]">
            <div className="md:col-span-3">
              <label
                htmlFor="hist-start-date"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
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
                  aria-invalid={Boolean(validationError)}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setValidationError(null);
                  }}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm font-medium text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-white/[0.09] dark:bg-[#0a0d12] dark:text-slate-100"
                />
              </div>
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="hist-end-date"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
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
                  aria-invalid={Boolean(validationError)}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setValidationError(null);
                  }}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm font-medium text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-white/[0.09] dark:bg-[#0a0d12] dark:text-slate-100"
                />
              </div>
            </div>

            <div className="md:col-span-4">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Date Presets
              </span>
              <div className="mt-1.5 inline-flex w-full rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 dark:border-white/[0.08] dark:bg-[#0a0d12]">
                {PRESET_OPTIONS.map((preset) => {
                  const presetEnd = getDaysAgoIso(5);
                  const presetStart = getDaysAgoIso(5 + preset.span);
                  const isSelected = startDate === presetStart && endDate === presetEnd;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => applyPreset(preset.span)}
                      className={`min-h-[34px] flex-1 rounded-lg px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                        isSelected
                          ? 'bg-sky-600 text-white shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-sky-600/20 transition hover:bg-sky-500 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Analyze Range
              </button>
            </div>
          </div>

          {validationError && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm font-medium text-rose-600 dark:text-rose-300"
            >
              {validationError}
            </p>
          )}
        </form>
      </section>

      {/* Dirty Draft Notice (results & save stay locked to last successful analysis) */}
      {isQueryDirty && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-300"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Query inputs changed. The results below still reflect{' '}
            <strong>
              {submittedQuery.location.resolvedName || submittedQuery.location.locationName}
            </strong>{' '}
            ({submittedQuery.startDate} → {submittedQuery.endDate}). Click{' '}
            <strong>Analyze Range</strong> to update before saving.
          </span>
        </div>
      )}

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
            onClick={refresh}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {loading && !historicalData && (
        <div className="space-y-5" aria-busy="true" aria-label="Loading historical weather">
          <div className="h-20 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800/70" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800/70"
              />
            ))}
          </div>
        </div>
      )}

      {/* Historical Results Tied Strictly to Last Successful Query */}
      {historicalData && (
        <>
          {/* Result Identity & Save Action Bar */}
          <section
            aria-label="Analyzed historical query summary"
            className="wq-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold uppercase tracking-wider text-sky-600 dark:text-cyan-300">
                  Analyzed Results
                </span>
                {loading && (
                  <span className="inline-flex items-center gap-1 text-cyan-500">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Updating...
                  </span>
                )}
              </div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {submittedQuery.location.resolvedName || submittedQuery.location.locationName}
                {submittedQuery.location.country ? `, ${submittedQuery.location.country}` : ''}
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="font-mono tabular-nums">
                  Dates: {submittedQuery.startDate} → {submittedQuery.endDate}
                </span>
                <span>Timezone: {historicalData.timezone}</span>
                <span className="tabular-nums">
                  Observations: {historicalData.daily.length} day
                  {historicalData.daily.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            <button
              ref={saveTriggerRef}
              type="button"
              disabled={loading || isQueryDirty || !historicalData}
              onClick={() => setSaveModalOpen(true)}
              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
            >
              <BookmarkPlus className="h-4 w-4" />
              Save Historical Query
            </button>
          </section>

          {/* Concise ERA5 Archive Notice (more prominent when partial coverage/lag exists) */}
          <div
            className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-xs ${
              hasPartialCoverage
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                : 'border-indigo-400/20 bg-indigo-500/[0.06] text-slate-700 dark:text-indigo-200/85'
            }`}
          >
            <Info
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                hasPartialCoverage ? 'text-amber-500' : 'text-indigo-400'
              }`}
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              <strong className="font-semibold">{historicalData.data_source}:</strong>{' '}
              {historicalData.archive_note}
            </p>
          </div>

          {/* 4 Summary Metric Cards (1 desktop row, 2-col mobile grid) */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="wq-card flex flex-col justify-between p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Period Min
                </span>
                <ArrowDownRight className="h-4 w-4 text-violet-400" aria-hidden="true" />
              </div>
              <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 sm:text-3xl dark:text-white">
                {formatTemp(summaries.minTemp, tempUnit, 1)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Lowest daily minimum
              </p>
            </div>

            <div className="wq-card flex flex-col justify-between p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Period Max
                </span>
                <ArrowUpRight className="h-4 w-4 text-amber-400" aria-hidden="true" />
              </div>
              <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 sm:text-3xl dark:text-white">
                {formatTemp(summaries.maxTemp, tempUnit, 1)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Highest daily peak
              </p>
            </div>

            <div className="wq-card flex flex-col justify-between p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Mean Temp
                </span>
                <Thermometer className="h-4 w-4 text-sky-400" aria-hidden="true" />
              </div>
              <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 sm:text-3xl dark:text-white">
                {formatTemp(summaries.avgTemp, tempUnit, 1)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Average of {summaries.dayCount} daily means
              </p>
            </div>

            <div className="wq-card flex flex-col justify-between p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Total Precip
                </span>
                <CloudRain className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              </div>
              <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 sm:text-3xl dark:text-white">
                {summaries.totalPrecip !== null ? `${summaries.totalPrecip.toFixed(1)} mm` : '—'}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Cumulative period volume
              </p>
            </div>
          </div>

          {/* Balanced 2-Column Charts */}
          <HistoricalTrendCharts daily={historicalData.daily} unit={tempUnit} theme={theme} />

          {/* Daily Breakdown Table (sticky Date column for local mobile horizontal scroll) */}
          <section className="wq-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 px-5 py-4 dark:border-white/[0.06]">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Daily Observations ({historicalData.daily.length} days · {historicalData.timezone})
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {submittedQuery.startDate} → {submittedQuery.endDate}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:bg-white/[0.02] dark:text-slate-400">
                  <tr>
                    <th className="sticky left-0 z-10 bg-slate-50 px-5 py-3 dark:bg-[#12161f]">
                      Date
                    </th>
                    <th className="px-5 py-3">Condition</th>
                    <th className="px-5 py-3 text-right">Min</th>
                    <th className="px-5 py-3 text-right">Mean</th>
                    <th className="px-5 py-3 text-right">Max</th>
                    <th className="px-5 py-3 text-right">Precipitation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {historicalData.daily.map((day) => (
                    <tr
                      key={day.date}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                    >
                      <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-5 py-3 font-medium text-slate-900 dark:bg-[#12161f] dark:text-slate-100">
                        {formatShortDate(day.date)}
                      </td>
                      <td className="px-5 py-3">
                        <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
                          <WeatherIcon
                            weatherCode={day.weather_code}
                            isDay
                            className="h-4 w-4 text-sky-500 dark:text-cyan-400"
                          />
                          {day.condition}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-violet-600 dark:text-violet-300">
                        {formatTemp(day.temp_min_c, tempUnit)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-sky-700 dark:text-cyan-300">
                        {formatTemp(day.temp_mean_c, tempUnit)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-amber-600 dark:text-amber-300">
                        {formatTemp(day.temp_max_c, tempUnit)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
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
        location={submittedQuery.location}
        queryType="historical"
        startDate={submittedQuery.startDate}
        endDate={submittedQuery.endDate}
        submitting={saving}
        returnFocusRef={saveTriggerRef}
        onClose={() => setSaveModalOpen(false)}
        onConfirm={handleSaveHistorical}
      />
    </div>
  );
}
