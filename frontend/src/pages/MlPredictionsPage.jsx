import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  Calendar,
  CheckCircle2,
  CloudRain,
  Cpu,
  Info,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Thermometer,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fetchMlMetrics,
  fetchMlModels,
  fetchMlStatus,
  isRequestCanceled,
  predictMlRainfall,
  predictMlTemperature,
} from '../services/api';
import { convertTemp, formatShortDate, formatTemp } from '../utils/weather';

const CITY_PRESETS = [
  {
    id: 'chennai',
    label: 'Chennai, India',
    city: 'Chennai',
    latitude: 13.0878,
    longitude: 80.2785,
    supported: true,
    note: 'Calibrated ERA5 domain (2015–2025)',
  },
  {
    id: 'london',
    label: 'London, UK',
    city: 'London',
    latitude: 51.5074,
    longitude: -0.1278,
    supported: false,
    note: 'Unsupported — outside Chennai training domain',
  },
  {
    id: 'new_york',
    label: 'New York, USA',
    city: 'New York',
    latitude: 40.7128,
    longitude: -74.006,
    supported: false,
    note: 'Unsupported — outside Chennai training domain',
  },
];

const SERIES_OPTIONS = [
  { value: 90, label: '90 Days' },
  { value: 180, label: '180 Days' },
  { value: 365, label: '365 Days' },
  { value: 730, label: 'Full Holdout (730d)' },
];

export default function MlPredictionsPage({ tempUnit = 'C', theme = 'dark' }) {
  const [selectedCityId, setSelectedCityId] = useState('chennai');
  const [inputSource, setInputSource] = useState('live_recent_window');
  const [backtestDate, setBacktestDate] = useState('2024-11-15');
  const [seriesDays, setSeriesDays] = useState(180);
  const [importanceTab, setImportanceTab] = useState('temp_xgb');

  const [statusData, setStatusData] = useState(null);
  const [modelsData, setModelsData] = useState(null);
  const [metricsData, setMetricsData] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState(null);

  const [tempPrediction, setTempPrediction] = useState(null);
  const [rainPrediction, setRainPrediction] = useState(null);
  const [predicting, setPredicting] = useState(true);
  const [predictionError, setPredictionError] = useState(null);
  const [predictTrigger, setPredictTrigger] = useState(0);

  const selectedCity = useMemo(
    () => CITY_PRESETS.find((c) => c.id === selectedCityId) || CITY_PRESETS[0],
    [selectedCityId]
  );

  // Load status, model metadata, and holdout evaluation charts
  useEffect(() => {
    const controller = new AbortController();

    async function loadMlDashboard() {
      setLoadingOverview(true);
      setOverviewError(null);
      try {
        const [statusRes, modelsRes, metricsRes] = await Promise.all([
          fetchMlStatus({ signal: controller.signal }),
          fetchMlModels({ signal: controller.signal }),
          fetchMlMetrics(seriesDays, { signal: controller.signal }),
        ]);
        setStatusData(statusRes);
        setModelsData(modelsRes);
        setMetricsData(metricsRes);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        setOverviewError(err.message);
      } finally {
        if (!controller.signal.aborted) {
          setLoadingOverview(false);
        }
      }
    }

    loadMlDashboard();
    return () => controller.abort();
  }, [seriesDays]);

  useEffect(() => {
    const controller = new AbortController();

    async function executePredictions() {
      setPredicting(true);
      setPredictionError(null);

      const payload = {
        city: selectedCity.city,
        latitude: selectedCity.latitude,
        longitude: selectedCity.longitude,
        input_source: inputSource,
        ...(inputSource === 'era5_historical' ? { target_date: backtestDate } : {}),
      };

      try {
        const [tempRes, rainRes] = await Promise.all([
          predictMlTemperature(payload, { signal: controller.signal }),
          predictMlRainfall(payload, { signal: controller.signal }),
        ]);
        setTempPrediction(tempRes);
        setRainPrediction(rainRes);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        setTempPrediction(null);
        setRainPrediction(null);
        setPredictionError(err.message);
      } finally {
        if (!controller.signal.aborted) {
          setPredicting(false);
        }
      }
    }

    executePredictions();
    return () => controller.abort();
  }, [selectedCity, inputSource, backtestDate, predictTrigger]);

  const tempChartData = useMemo(() => {
    const rows = metricsData?.holdout_series?.temperature || [];
    return rows.map((row) => ({
      date: formatShortDate(row.target_date),
      rawDate: row.target_date,
      actual: convertTemp(row.actual, tempUnit),
      xgb: convertTemp(row.xgb_pred, tempUnit),
      rf: convertTemp(row.rf_pred, tempUnit),
    }));
  }, [metricsData, tempUnit]);

  const rainChartData = useMemo(() => {
    const rows = metricsData?.holdout_series?.rainfall || [];
    return rows.map((row) => ({
      date: formatShortDate(row.target_date),
      actualMm: row.actual_mm,
      rfMm: row.rf_pred_mm,
      xgbMm: row.xgb_pred_mm,
      xgbProbPct: Math.round((row.xgb_rain_prob ?? 0) * 100),
      rfProbPct: Math.round((row.rf_rain_prob ?? 0) * 100),
    }));
  }, [metricsData]);

  const importanceChartData = useMemo(() => {
    const rawList = metricsData?.feature_importance?.[importanceTab] || [];
    return rawList.slice(0, 8).map((item) => ({
      feature: item.feature,
      importancePct: Number((item.importance * 100).toFixed(2)),
    }));
  }, [metricsData, importanceTab]);

  const gridStroke = theme === 'dark' ? 'rgba(148, 163, 184, 0.14)' : '#e2e8f0';
  const tickFill = theme === 'dark' ? '#94a3b8' : '#64748b';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
    borderColor: theme === 'dark' ? 'rgba(255,255,255,0.12)' : '#e2e8f0',
    borderRadius: '0.75rem',
    fontSize: '12px',
  };

  const holdoutTemp = metricsData?.holdout_test_metrics?.temperature;
  const holdoutRainReg = metricsData?.holdout_test_metrics?.rainfall_regression;
  const holdoutRainClf = metricsData?.holdout_test_metrics?.rainfall_occurrence_ge_1mm;

  return (
    <div className="space-y-6">
      {/* Page Header & Explicit Experimental Disclaimer */}
      <section className="wq-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/25 bg-cyan-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-700 dark:bg-cyan-500/10 dark:text-cyan-300">
                <BrainCircuit className="h-3.5 w-3.5" />
                CPU ML Inference
              </span>
              {statusData && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    statusData.service_status === 'ready'
                      ? 'border-emerald-500/25 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                      : 'border-amber-500/30 bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'
                  }`}
                >
                  <CheckCircle2 className="h-3 w-3" />
                  {statusData.service_status === 'ready'
                    ? 'Models Ready (Cached)'
                    : `Status: ${statusData.service_status}`}
                </span>
              )}
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              ML Next-Day Weather Predictions
            </h1>
            <p className="max-w-3xl text-sm text-slate-600 dark:text-slate-400">
              Compare <strong>XGBoost</strong> (primary) and <strong>Random Forest</strong> models
              trained strictly on 2015–2025 Chennai, India daily ERA5 reanalysis against chronological
              2024–2025 holdout baselines.
            </p>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 lg:max-w-sm dark:bg-amber-500/10 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <p className="leading-relaxed">
                <strong>Not an official forecast:</strong> These are experimental ML model estimates
                calibrated exclusively for <strong>Chennai ERA5</strong> data. Use Overview for
                official Open-Meteo forecasts.
              </p>
            </div>
          </div>
        </div>

        {/* Interactive Controls: City Selection & Prediction Period/Source */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-200/80 pt-5 md:grid-cols-12 md:items-end dark:border-white/[0.08]">
          <div className="md:col-span-4">
            <label
              htmlFor="ml-city-select"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              City Domain Selection
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <select
                id="ml-city-select"
                value={selectedCityId}
                onChange={(e) => setSelectedCityId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-white/10 dark:bg-[#0d1118] dark:text-white"
              >
                {CITY_PRESETS.map((city) => (
                  <option key={city.id} value={city.id}>
                    {city.label} — {city.supported ? 'Supported' : 'Unsupported'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="ml-source-select"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Prediction Period & Input Source
            </label>
            <select
              id="ml-source-select"
              value={inputSource}
              onChange={(e) => setInputSource(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-white/10 dark:bg-[#0d1118] dark:text-white"
            >
              <option value="live_recent_window">
                Next-Day Live Estimate (Open-Meteo Forecast/Recent Window)
              </option>
              <option value="era5_historical">
                Historical ERA5 Backtest (2015–2025 Verified Archive)
              </option>
            </select>
          </div>

          {inputSource === 'era5_historical' ? (
            <div className="md:col-span-2">
              <label
                htmlFor="ml-backtest-date"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                Target Date
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="ml-backtest-date"
                  type="date"
                  min="2015-01-15"
                  max="2025-12-31"
                  value={backtestDate}
                  onChange={(e) => setBacktestDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-white/10 dark:bg-[#0d1118] dark:text-white"
                />
              </div>
            </div>
          ) : (
            <div className="md:col-span-2">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-[#0d1118] dark:text-slate-300">
                Horizon: <strong>Tomorrow (t + 1)</strong>
              </div>
            </div>
          )}

          <div className="md:col-span-2">
            <button
              type="button"
              disabled={predicting}
              onClick={() => setPredictTrigger((n) => n + 1)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {predicting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Run Inference
            </button>
          </div>
        </div>

        {/* City Domain Notice & Data Source Provenance */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Domain status:{' '}
            <strong
              className={
                selectedCity.supported
                  ? 'text-emerald-600 dark:text-emerald-300'
                  : 'text-rose-600 dark:text-rose-300'
              }
            >
              {selectedCity.note}
            </strong>
          </span>
          {tempPrediction && (
            <span>
              Input source: <strong className="text-slate-700 dark:text-slate-200">{tempPrediction.input_data_label}</strong>
              {' · '}Obs {tempPrediction.observation_date} → Target {tempPrediction.target_date}
            </span>
          )}
        </div>
      </section>

      {/* Prediction Error / Unsupported City Guard */}
      {predictionError && (
        <section className="wq-card border-rose-500/35 bg-rose-50/70 p-5 dark:bg-rose-950/30">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
            <div>
              <h2 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                Prediction Blocked — Domain or Runtime Constraint
              </h2>
              <p className="mt-1 text-sm text-rose-800 dark:text-rose-300">{predictionError}</p>
            </div>
          </div>
        </section>
      )}

      {/* Live / Backtest Prediction Cards */}
      {predicting && !tempPrediction && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
          <div className="h-64 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
        </div>
      )}

      {tempPrediction && rainPrediction && (
        <section className="grid gap-5 lg:grid-cols-2">
          {/* Temperature Prediction Card */}
          <article className="wq-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300">
                  <Thermometer className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Next-Day Mean Temperature
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Target date: {formatShortDate(tempPrediction.target_date)} ({tempPrediction.target_date})
                  </p>
                </div>
              </div>
              <span className="rounded-lg border border-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-500 dark:border-white/10 dark:text-slate-400">
                {tempPrediction.inference_time_ms} ms
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-amber-500/30 bg-amber-50/70 p-4 dark:bg-amber-500/[0.08]">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  Primary · XGBoost
                </span>
                <div className="mt-1.5 text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatTemp(tempPrediction.xgboost_predicted_temp_c, tempUnit)}
                </div>
                {tempPrediction.xgboost_error_c !== null && (
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Error vs ERA5: {tempPrediction.xgboost_error_c > 0 ? '+' : ''}
                    {tempPrediction.xgboost_error_c.toFixed(2)}°C
                  </p>
                )}
              </div>

              <div className="wq-card-subtle p-4">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-600 dark:text-cyan-300">
                  Comparison · Random Forest
                </span>
                <div className="mt-1.5 text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatTemp(tempPrediction.random_forest_predicted_temp_c, tempUnit)}
                </div>
                {tempPrediction.random_forest_error_c !== null && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Error vs ERA5: {tempPrediction.random_forest_error_c > 0 ? '+' : ''}
                    {tempPrediction.random_forest_error_c.toFixed(2)}°C
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div className="wq-card-subtle p-3">
                <p className="text-slate-500 dark:text-slate-400">Persistence (Day t)</p>
                <p className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatTemp(tempPrediction.persistence_baseline_temp_c, tempUnit)}
                </p>
              </div>
              <div className="wq-card-subtle p-3">
                <p className="text-slate-500 dark:text-slate-400">Day t Humidity</p>
                <p className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">
                  {tempPrediction.latest_observation.humidity_mean_pct}%
                </p>
              </div>
              <div className="wq-card-subtle col-span-2 p-3 sm:col-span-1">
                <p className="text-slate-500 dark:text-slate-400">
                  {tempPrediction.actual_temp_c !== null ? 'Actual ERA5 Temp' : 'Day t Pressure'}
                </p>
                <p className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">
                  {tempPrediction.actual_temp_c !== null
                    ? formatTemp(tempPrediction.actual_temp_c, tempUnit)
                    : `${tempPrediction.latest_observation.pressure_msl_mean_hpa} hPa`}
                </p>
              </div>
            </div>
          </article>

          {/* Rainfall Prediction Card */}
          <article className="wq-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-50 text-cyan-600 dark:bg-cyan-500/10 dark:text-cyan-300">
                  <CloudRain className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Next-Day Rain Occurrence & Amount
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Binary event threshold: ≥ 1.0 mm daily precipitation
                  </p>
                </div>
              </div>
              <span className="rounded-lg border border-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-500 dark:border-white/10 dark:text-slate-400">
                {rainPrediction.inference_time_ms} ms
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-violet-500/30 bg-violet-50/70 p-4 dark:bg-violet-500/[0.08]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                    Primary · XGBoost Clf
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      rainPrediction.xgboost_rain_likely
                        ? 'bg-cyan-500/20 text-cyan-800 dark:text-cyan-200'
                        : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {rainPrediction.xgboost_rain_likely ? 'Rain Likely' : 'Dry / Trace'}
                  </span>
                </div>
                <div className="mt-1.5 text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {Math.round(rainPrediction.xgboost_rain_probability * 100)}%
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  RF Clf comparison:{' '}
                  <strong>{Math.round(rainPrediction.random_forest_rain_probability * 100)}%</strong>{' '}
                  (cutoff {Math.round(rainPrediction.xgboost_threshold * 100)}%)
                </p>
              </div>

              <div className="wq-card-subtle p-4">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                  Experimental Amount (RF / XGB)
                </span>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {rainPrediction.random_forest_predicted_rain_mm.toFixed(1)} mm
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    (XGB: {rainPrediction.xgboost_predicted_rain_mm.toFixed(1)} mm)
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {rainPrediction.actual_rain_mm !== null
                    ? `Actual ERA5: ${rainPrediction.actual_rain_mm.toFixed(1)} mm (${
                        rainPrediction.actual_rain_occurred ? 'Rain >= 1 mm' : 'Dry/Trace'
                      })`
                    : `Day t precip: ${rainPrediction.latest_observation.precip_sum_mm.toFixed(1)} mm`}
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:bg-amber-500/[0.08] dark:text-amber-200">
              {rainPrediction.regression_uncertainty_warning}
            </div>
          </article>
        </section>
      )}

      {/* Loading / Error for Evaluation Overview */}
      {overviewError && (
        <section className="wq-card border-rose-500/30 p-5 text-sm text-rose-600 dark:text-rose-300">
          Failed to load ML evaluation metrics: {overviewError}
        </section>
      )}

      {loadingOverview && !metricsData && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="h-80 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
          <div className="h-80 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
        </div>
      )}

      {metricsData && (
        <>
          {/* Actual vs Predicted Charts (2024–2025 Holdout Test Set) */}
          <section className="wq-card p-5 sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Actual vs Predicted Comparison (2024–2025 Chronological Holdout)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Out-of-sample test predictions on unseen 2024–2025 Chennai ERA5 observations
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SERIES_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSeriesDays(opt.value)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      seriesDays === opt.value
                        ? 'bg-sky-600 text-white dark:bg-cyan-500/20 dark:text-cyan-300'
                        : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              {/* Temperature Actual vs Predicted Chart */}
              <div className="wq-card-subtle min-w-0 p-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Next-Day Mean Temperature (°{tempUnit})
                </h3>
                <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                  Actual ERA5 vs XGBoost & Random Forest holdout trajectories
                </p>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={tempChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis dataKey="date" tick={{ fill: tickFill, fontSize: 11 }} minTickGap={34} />
                      <YAxis
                        domain={['auto', 'auto']}
                        tick={{ fill: tickFill, fontSize: 11 }}
                        unit={`°${tempUnit}`}
                        width={46}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line
                        type="monotone"
                        dataKey="actual"
                        name="Actual (ERA5)"
                        stroke={theme === 'dark' ? '#e2e8f0' : '#0f172a'}
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="xgb"
                        name="XGBoost"
                        stroke="#f59e0b"
                        strokeWidth={1.7}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="rf"
                        name="Random Forest"
                        stroke="#38bdf8"
                        strokeWidth={1.5}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Rain Occurrence Probability & Precip Chart */}
              <div className="wq-card-subtle min-w-0 p-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Rain Occurrence Probability (%) vs Actual Precip (mm)
                </h3>
                <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                  XGBoost wet-day probability spikes cleanly ahead of monsoon rain events
                </p>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={rainChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis dataKey="date" tick={{ fill: tickFill, fontSize: 11 }} minTickGap={34} />
                      <YAxis
                        yAxisId="prob"
                        domain={[0, 100]}
                        tick={{ fill: tickFill, fontSize: 11 }}
                        unit="%"
                        width={42}
                      />
                      <YAxis
                        yAxisId="mm"
                        orientation="right"
                        tick={{ fill: tickFill, fontSize: 11 }}
                        unit="mm"
                        width={46}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line
                        yAxisId="prob"
                        type="monotone"
                        dataKey="xgbProbPct"
                        name="XGBoost P(rain) %"
                        stroke="#a78bfa"
                        strokeWidth={1.8}
                        dot={false}
                      />
                      <Line
                        yAxisId="prob"
                        type="monotone"
                        dataKey="rfProbPct"
                        name="RF P(rain) %"
                        stroke="#22d3ee"
                        strokeWidth={1.4}
                        dot={false}
                      />
                      <Line
                        yAxisId="mm"
                        type="monotone"
                        dataKey="actualMm"
                        name="Actual Rain (mm)"
                        stroke="#38bdf8"
                        strokeOpacity={0.55}
                        strokeWidth={1.2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </section>

          {/* Model Performance Comparison Tables */}
          <section className="grid gap-6 lg:grid-cols-2">
            {/* Temperature & Rainfall Regression Comparison */}
            <div className="wq-card p-5 sm:p-6">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Holdout Regression Metrics (2024–2025)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Measured on 730 unseen test days in °C (MAE / RMSE / R²)
              </p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 dark:border-white/[0.08] dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 pr-3">Task & Model</th>
                      <th className="px-3 py-2.5 text-right">MAE</th>
                      <th className="px-3 py-2.5 text-right">RMSE</th>
                      <th className="pl-3 py-2.5 text-right">R²</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-white/[0.06]">
                    {holdoutTemp &&
                      [
                        ['Temp · XGBoost (Primary)', holdoutTemp.xgboost, '°C', true],
                        ['Temp · Random Forest', holdoutTemp.random_forest, '°C', false],
                        ['Temp · Persistence Baseline', holdoutTemp.persistence_baseline, '°C', false],
                        ['Temp · 7-Day Rolling Mean', holdoutTemp.rolling_7d_baseline, '°C', false],
                      ].map(([label, m, unit, highlight]) => (
                        <tr
                          key={label}
                          className={highlight ? 'bg-amber-50/50 dark:bg-amber-500/[0.06]' : ''}
                        >
                          <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                            {label}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {m.mae.toFixed(4)} {unit}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {m.rmse.toFixed(4)} {unit}
                          </td>
                          <td className="pl-3 py-2.5 text-right font-semibold text-emerald-600 dark:text-emerald-300">
                            {m.r2.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                    {holdoutRainReg &&
                      [
                        ['Rain (mm) · Random Forest (Exp.)', holdoutRainReg.random_forest, 'mm'],
                        ['Rain (mm) · XGBoost (Exp.)', holdoutRainReg.xgboost, 'mm'],
                        ['Rain (mm) · Persistence Baseline', holdoutRainReg.persistence_baseline, 'mm'],
                      ].map(([label, m, unit]) => (
                        <tr key={label}>
                          <td className="py-2.5 pr-3 font-medium text-slate-700 dark:text-slate-300">
                            {label}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {m.mae.toFixed(4)} {unit}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {m.rmse.toFixed(4)} {unit}
                          </td>
                          <td className="pl-3 py-2.5 text-right font-semibold text-amber-600 dark:text-amber-300">
                            {m.r2.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Rain Occurrence Classification & Feature Importance */}
            <div className="wq-card p-5 sm:p-6">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Rain Occurrence Classification (≥ 1.0 mm) & Feature Drivers
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Classification metrics on 2024–2025 holdout (positive rate = 36.7%)
              </p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 dark:border-white/[0.08] dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 pr-2">Model</th>
                      <th className="px-2 py-2.5 text-right">Prec</th>
                      <th className="px-2 py-2.5 text-right">Rec</th>
                      <th className="px-2 py-2.5 text-right">F1</th>
                      <th className="pl-2 py-2.5 text-right">ROC-AUC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-white/[0.06]">
                    {holdoutRainClf &&
                      [
                        ['XGBoost Clf (Primary)', holdoutRainClf.xgboost, true],
                        ['Random Forest Clf', holdoutRainClf.random_forest, false],
                        ['Persistence Baseline', holdoutRainClf.persistence_baseline, false],
                      ].map(([label, m, highlight]) => (
                        <tr
                          key={label}
                          className={highlight ? 'bg-violet-50/60 dark:bg-violet-500/[0.08]' : ''}
                        >
                          <td className="py-2.5 pr-2 font-medium text-slate-900 dark:text-white">
                            {label}
                          </td>
                          <td className="px-2 py-2.5 text-right">{m.precision.toFixed(3)}</td>
                          <td className="px-2 py-2.5 text-right">{m.recall.toFixed(3)}</td>
                          <td className="px-2 py-2.5 text-right font-semibold">{m.f1.toFixed(3)}</td>
                          <td className="pl-2 py-2.5 text-right font-semibold text-cyan-600 dark:text-cyan-300">
                            {m.roc_auc.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-5 border-t border-slate-200/70 pt-4 dark:border-white/[0.08]">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Top Feature Importance (%)
                  </span>
                  <div className="flex gap-1.5">
                    {[
                      ['temp_xgb', 'Temp XGB'],
                      ['temp_rf', 'Temp RF'],
                      ['rain_clf_xgb', 'Rain XGB'],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setImportanceTab(key)}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                          importanceTab === key
                            ? 'bg-sky-600 text-white dark:bg-cyan-500/20 dark:text-cyan-300'
                            : 'border border-slate-200 text-slate-600 dark:border-white/10 dark:text-slate-400'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={importanceChartData} layout="vertical" margin={{ left: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                      <XAxis type="number" tick={{ fill: tickFill, fontSize: 10 }} unit="%" />
                      <YAxis
                        type="category"
                        dataKey="feature"
                        tick={{ fill: tickFill, fontSize: 10 }}
                        width={118}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="importancePct" name="Importance (%)" fill="#38bdf8" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </section>

          {/* Model Provenance & Limitations */}
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="wq-card p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <Cpu className="h-4.5 w-4.5 text-cyan-500" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Training Provenance & Chronological Splits
                </h2>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <div className="wq-card-subtle p-3">
                  <p className="text-slate-500 dark:text-slate-400">Train (2015–2022)</p>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {metricsData.dataset.train_rows} days
                  </p>
                </div>
                <div className="wq-card-subtle p-3">
                  <p className="text-slate-500 dark:text-slate-400">Validation (2023)</p>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {metricsData.dataset.validation_rows} days
                  </p>
                </div>
                <div className="wq-card-subtle col-span-2 p-3 sm:col-span-1">
                  <p className="text-slate-500 dark:text-slate-400">Holdout (2024–2025)</p>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {metricsData.dataset.test_rows} days
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Features: {modelsData?.feature_count ?? 34} strictly causal daily variables (day-t
                observations, t-1/t-3/t-7 lags, 7d/14d causal rolling windows, wind vectors, and
                calendar harmonics). Hardware: {metricsData.training_environment.hardware}.
              </p>
            </div>

            <div className="wq-card p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <Info className="h-4.5 w-4.5 text-amber-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Model Limitations & Confidence Notes
                </h2>
              </div>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {(metricsData.limitations || []).map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
