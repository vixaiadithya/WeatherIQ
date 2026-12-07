import { useCallback, useEffect, useState } from 'react';
import {
  BookmarkPlus,
  CloudRain,
  Compass,
  Droplets,
  Gauge,
  RefreshCw,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Wind,
} from 'lucide-react';
import LocationSearchBar from '../components/LocationSearchBar';
import SaveRecordModal from '../components/SaveRecordModal';
import WeatherIcon from '../components/WeatherIcon';
import WeatherMap from '../components/WeatherMap';
import { OverviewHourlyCharts } from '../components/ChartsPanel';
import {
  createWeatherRecord,
  fetchCurrentWeather,
  fetchForecast,
  isRequestCanceled,
} from '../services/api';
import {
  formatCompassDirection,
  formatObservedTime,
  formatShortDate,
  formatTemp,
  getWeatherPresentation,
} from '../utils/weather';

function MetricTile({ icon: Icon, label, value, subtext }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
        <Icon className="h-4 w-4 text-sky-500" aria-hidden="true" />
        <span>{label}</span>
      </div>
      <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-white">{value}</p>
      {subtext && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtext}</p>}
    </div>
  );
}

export default function OverviewPage({
  activeLocation,
  onLocationChange,
  tempUnit,
  theme,
  savedRecords,
  onRecordSaved,
  onNotify,
}) {
  const [current, setCurrent] = useState(null);
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [locating, setLocating] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveMode, setSaveMode] = useState('current');
  const [saving, setSaving] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function loadWeather() {
      setLoading(true);
      setError(null);
      try {
        const [currentData, forecastData] = await Promise.all([
          fetchCurrentWeather(activeLocation.latitude, activeLocation.longitude, {
            signal: controller.signal,
          }),
          fetchForecast(activeLocation.latitude, activeLocation.longitude, 5, {
            signal: controller.signal,
          }),
        ]);
        setCurrent(currentData);
        setForecast(forecastData);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        setCurrent(null);
        setForecast(null);
        setError(err.message);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadWeather();
    return () => controller.abort();
  }, [activeLocation.latitude, activeLocation.longitude, refreshToken]);

  const handleUseCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      onNotify({
        type: 'error',
        title: 'Geolocation Unsupported',
        message: 'Your browser does not support geolocation.',
      });
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        onLocationChange({
          locationName: 'My Current Location',
          resolvedName: `Device Location (${position.coords.latitude.toFixed(2)}, ${position.coords.longitude.toFixed(2)})`,
          country: null,
          latitude: Number(position.coords.latitude.toFixed(4)),
          longitude: Number(position.coords.longitude.toFixed(4)),
          isPreciseLocation: true,
        });
        onNotify({
          type: 'info',
          title: 'Location Detected',
          message:
            'Showing weather for your current coordinates. Nothing is saved unless you explicitly consent and save.',
        });
      },
      (geoError) => {
        setLocating(false);
        const msg =
          geoError.code === geoError.PERMISSION_DENIED
            ? 'Location permission was denied. Please search for a city or click the map instead.'
            : 'Unable to determine your current location. Please search manually.';
        onNotify({
          type: 'error',
          title: 'Geolocation Unavailable',
          message: msg,
        });
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  }, [onLocationChange, onNotify]);

  const handleMapSelect = useCallback(
    (lat, lon) => {
      onLocationChange({
        locationName: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        resolvedName: `Map Selection (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
        country: null,
        latitude: lat,
        longitude: lon,
        isPreciseLocation: false,
      });
    },
    [onLocationChange]
  );

  async function handleSaveRecord({ notes, locationConsent }) {
    setSaving(true);
    try {
      const created = await createWeatherRecord({
        location_name: activeLocation.locationName,
        latitude: activeLocation.latitude,
        longitude: activeLocation.longitude,
        resolved_name: activeLocation.resolvedName,
        country: activeLocation.country,
        query_type: saveMode,
        notes,
        is_precise_location: Boolean(activeLocation.isPreciseLocation),
        location_consent: locationConsent,
      });
      setSaveModalOpen(false);
      onRecordSaved(created);
      onNotify({
        type: 'success',
        title: 'Weather Record Saved',
        message: `Saved ${saveMode} snapshot for ${created.resolved_name || created.location_name}.`,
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

  const presentation = getWeatherPresentation(current?.weather_code, current?.is_day);
  const todayUv = forecast?.daily?.[0]?.uv_index_max;

  return (
    <div className="space-y-6">
      {/* Search & Action Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex-1">
          <LocationSearchBar
            onSelectLocation={onLocationChange}
            onUseCurrentLocation={handleUseCurrentLocation}
            locating={locating}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRefreshToken((n) => n + 1)}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={loading || !current}
            onClick={() => {
              setSaveMode('current');
              setSaveModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-sky-500 disabled:opacity-50"
          >
            <BookmarkPlus className="h-4 w-4" />
            Save Current
          </button>
          <button
            type="button"
            disabled={loading || !forecast}
            onClick={() => {
              setSaveMode('forecast');
              setSaveModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-sm font-medium text-sky-700 hover:bg-sky-500/20 disabled:opacity-50 dark:text-sky-300"
          >
            <BookmarkPlus className="h-4 w-4" />
            Save 5-Day
          </button>
        </div>
      </div>

      {/* Error State with Retry */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-500/30 bg-rose-50 p-5 text-rose-900 dark:bg-rose-950/50 dark:text-rose-100"
        >
          <div>
            <h2 className="font-semibold">Unable to Load Live Weather</h2>
            <p className="mt-1 text-sm opacity-90">{error}</p>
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
        <div className="grid gap-6 lg:grid-cols-12" aria-busy="true" aria-label="Loading weather">
          <div className="h-80 animate-pulse rounded-2xl bg-slate-200 lg:col-span-7 dark:bg-slate-800" />
          <div className="h-80 animate-pulse rounded-2xl bg-slate-200 lg:col-span-5 dark:bg-slate-800" />
        </div>
      )}

      {/* Main Desktop-First Grid */}
      {!loading && current && (
        <>
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Hero + Metrics */}
            <div className="space-y-4 lg:col-span-7">
              <section
                className={`rounded-2xl bg-gradient-to-br p-6 shadow-md transition-all ${presentation.heroGradient}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${presentation.accentBadge}`}
                      >
                        {current.is_day ? 'Daytime' : 'Nighttime'}
                      </span>
                      <span className="text-xs opacity-80">
                        {current.timezone} ({current.timezone_abbreviation || 'Local'})
                      </span>
                    </div>
                    <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                      {activeLocation.resolvedName || activeLocation.locationName}
                    </h1>
                    {activeLocation.country && (
                      <p className="text-sm opacity-85">{activeLocation.country}</p>
                    )}
                    <p className="mt-1 text-xs opacity-75">
                      Observed: {formatObservedTime(current.observed_at)}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <WeatherIcon
                      weatherCode={current.weather_code}
                      isDay={current.is_day}
                      className="h-14 w-14 opacity-95"
                      label={current.condition}
                    />
                    <div className="text-right">
                      <p className="text-4xl font-bold tracking-tight sm:text-5xl">
                        {formatTemp(current.temperature_c, tempUnit)}
                      </p>
                      <p className="mt-1 text-sm font-medium opacity-90">{current.condition}</p>
                    </div>
                  </div>
                </div>
              </section>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <MetricTile
                  icon={Thermometer}
                  label="Feels Like"
                  value={formatTemp(current.feels_like_c, tempUnit)}
                  subtext="Apparent temperature"
                />
                <MetricTile
                  icon={Droplets}
                  label="Humidity"
                  value={
                    current.humidity_percent !== null && current.humidity_percent !== undefined
                      ? `${Math.round(current.humidity_percent)}%`
                      : '—'
                  }
                  subtext="Relative humidity"
                />
                <MetricTile
                  icon={Wind}
                  label="Wind"
                  value={
                    current.wind_speed_kmh !== null && current.wind_speed_kmh !== undefined
                      ? `${current.wind_speed_kmh.toFixed(1)} km/h`
                      : '—'
                  }
                  subtext={
                    <span className="inline-flex items-center gap-1">
                      <Compass className="h-3 w-3" />
                      {formatCompassDirection(current.wind_direction_deg)}
                    </span>
                  }
                />
                <MetricTile
                  icon={Gauge}
                  label="Pressure"
                  value={
                    current.pressure_hpa !== null && current.pressure_hpa !== undefined
                      ? `${Math.round(current.pressure_hpa)} hPa`
                      : '—'
                  }
                  subtext="Sea-level / surface"
                />
                <MetricTile
                  icon={CloudRain}
                  label="Precipitation"
                  value={
                    current.precipitation_mm !== null && current.precipitation_mm !== undefined
                      ? `${current.precipitation_mm.toFixed(1)} mm`
                      : '—'
                  }
                  subtext="Current interval"
                />
                <MetricTile
                  icon={Sun}
                  label="UV Index (Max)"
                  value={todayUv !== null && todayUv !== undefined ? todayUv.toFixed(1) : '—'}
                  subtext="Today's peak UV"
                />
              </div>
            </div>

            {/* Interactive Map */}
            <div className="lg:col-span-5">
              <WeatherMap
                latitude={activeLocation.latitude}
                longitude={activeLocation.longitude}
                locationLabel={activeLocation.resolvedName || activeLocation.locationName}
                savedLocations={savedRecords}
                onSelectCoordinates={handleMapSelect}
                heightClass="h-72 lg:h-[344px]"
              />
            </div>
          </div>

          {/* 5-Day Forecast Cards */}
          {forecast?.daily?.length > 0 && (
            <section aria-label="Five-day weather forecast">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  5-Day Forecast
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Timezone: {forecast.timezone}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {forecast.daily.map((day) => (
                  <article
                    key={day.date}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-sky-500/40 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {formatShortDate(day.date)}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {day.condition}
                        </p>
                      </div>
                      <WeatherIcon
                        weatherCode={day.weather_code}
                        isDay
                        className="h-7 w-7 text-sky-500"
                        label={day.condition}
                      />
                    </div>

                    <div className="mt-4 flex items-baseline justify-between">
                      <span className="text-lg font-bold text-slate-900 dark:text-white">
                        {formatTemp(day.temp_max_c, tempUnit, 0)}
                      </span>
                      <span className="text-sm text-slate-500 dark:text-slate-400">
                        Low {formatTemp(day.temp_min_c, tempUnit, 0)}
                      </span>
                    </div>

                    <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <div className="flex items-center justify-between">
                        <span>Rain chance</span>
                        <span className="font-medium text-sky-600 dark:text-sky-400">
                          {day.precipitation_probability_max ?? 0}%
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>UV max</span>
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {day.uv_index_max !== null && day.uv_index_max !== undefined
                            ? day.uv_index_max.toFixed(1)
                            : '—'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Sunrise className="h-3.5 w-3.5 text-amber-500" />
                          {day.sunrise ? day.sunrise.split('T')[1]?.slice(0, 5) : '—'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Sunset className="h-3.5 w-3.5 text-orange-500" />
                          {day.sunset ? day.sunset.split('T')[1]?.slice(0, 5) : '—'}
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* Hourly Recharts */}
          {forecast?.hourly && (
            <OverviewHourlyCharts hourly={forecast.hourly} unit={tempUnit} theme={theme} />
          )}
        </>
      )}

      <SaveRecordModal
        open={saveModalOpen}
        title={saveMode === 'forecast' ? 'Save 5-Day Forecast Record' : 'Save Current Weather Record'}
        location={activeLocation}
        queryType={saveMode}
        submitting={saving}
        onClose={() => setSaveModalOpen(false)}
        onConfirm={handleSaveRecord}
      />
    </div>
  );
}
