import { useCallback, useRef, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import CurrentHeroCard from '../components/CurrentHeroCard';
import ForecastListCard from '../components/ForecastListCard';
import LocationSearchBar from '../components/LocationSearchBar';
import OtherCitiesPanel from '../components/OtherCitiesPanel';
import SaveRecordModal from '../components/SaveRecordModal';
import TodayHighlightsPanel from '../components/TodayHighlightsPanel';
import WeatherMap from '../components/WeatherMap';
import { OverviewHourlyCharts } from '../components/ChartsPanel';
import { useOtherCitiesWeather } from '../hooks/useOtherCitiesWeather';
import { createWeatherRecord } from '../services/api';

export default function OverviewPage({
  activeLocation,
  onLocationChange,
  weatherState,
  tempUnit,
  theme,
  savedRecords,
  onRecordSaved,
  onNotify,
}) {
  const { current, forecast, loading, error, refresh } = weatherState;
  const {
    citiesWeather,
    loading: loadingCities,
    refresh: refreshCities,
  } = useOtherCitiesWeather(activeLocation);

  const searchInputRef = useRef(null);
  const [locating, setLocating] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveMode, setSaveMode] = useState('current');
  const [saving, setSaving] = useState(false);

  const handleFocusSearch = useCallback(() => {
    searchInputRef.current?.focus();
    searchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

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
            'Showing live weather for your coordinates. Nothing is saved unless you explicitly consent and save.',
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

  return (
    <div className="space-y-5">
      {/* Location Search & Geolocation Bar */}
      <LocationSearchBar
        inputRef={searchInputRef}
        onSelectLocation={onLocationChange}
        onUseCurrentLocation={handleUseCurrentLocation}
        locating={locating}
      />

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
            onClick={refresh}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </button>
        </div>
      )}

      {/* Updating Indicator during background refresh while keeping results visible */}
      {loading && current && (
        <div
          role="status"
          className="inline-flex items-center gap-2 rounded-full border border-cyan-500/25 bg-sky-500/10 px-3.5 py-1 text-xs font-medium text-sky-700 dark:text-cyan-300"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Updating live weather...
        </div>
      )}

      {/* Initial Loading Skeleton (shown only before first observation loads) */}
      {loading && !current && (
        <div className="space-y-6" aria-busy="true" aria-label="Loading weather">
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="h-80 animate-pulse rounded-3xl bg-slate-200 lg:col-span-4 dark:bg-slate-800" />
            <div className="h-80 animate-pulse rounded-3xl bg-slate-200 lg:col-span-8 dark:bg-slate-800" />
          </div>
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="h-72 animate-pulse rounded-3xl bg-slate-200 lg:col-span-5 dark:bg-slate-800" />
            <div className="h-72 animate-pulse rounded-3xl bg-slate-200 lg:col-span-7 dark:bg-slate-800" />
          </div>
        </div>
      )}

      {/* Main Bento Grid: Strict 1:2 (4:8) column alignment for upper & lower rows */}
      {current && (
        <>
          {/* Row 1: Current Hero + Today's Highlights (1:2 ratio at 1280px+) */}
          <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5 xl:col-span-4">
              <CurrentHeroCard
                activeLocation={activeLocation}
                current={current}
                tempUnit={tempUnit}
                loading={loading}
                onRefresh={refresh}
                onFocusSearch={handleFocusSearch}
                onSaveCurrent={() => {
                  setSaveMode('current');
                  setSaveModalOpen(true);
                }}
                onSaveForecast={() => {
                  setSaveMode('forecast');
                  setSaveModalOpen(true);
                }}
                canSaveForecast={Boolean(forecast)}
              />
            </div>
            <div className="lg:col-span-7 xl:col-span-8">
              <TodayHighlightsPanel
                current={current}
                todayForecast={forecast?.daily?.[0]}
                tempUnit={tempUnit}
              />
            </div>
          </div>

          {/* Row 2: 5-Day Forecast + Other Cities (aligned 1:2 ratio at 1280px+) */}
          <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5 xl:col-span-4">
              <ForecastListCard
                forecast={forecast}
                currentObservedAt={current?.observed_at}
                tempUnit={tempUnit}
              />
            </div>
            <div className="lg:col-span-7 xl:col-span-8">
              <OtherCitiesPanel
                citiesWeather={citiesWeather}
                loading={loadingCities}
                tempUnit={tempUnit}
                onSelectCity={onLocationChange}
                onRefresh={refreshCities}
              />
            </div>
          </div>

          {/* Row 3: Hourly Rain & Temperature Chart (7) + World Map (5) */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <OverviewHourlyCharts
                hourly={forecast?.hourly || []}
                unit={tempUnit}
                theme={theme}
                timezone={forecast?.timezone || current?.timezone}
                timezoneAbbreviation={
                  forecast?.timezone_abbreviation || current?.timezone_abbreviation
                }
              />
            </div>
            <div className="lg:col-span-5">
              <WeatherMap
                latitude={activeLocation.latitude}
                longitude={activeLocation.longitude}
                locationLabel={activeLocation.resolvedName || activeLocation.locationName}
                savedLocations={savedRecords}
                onSelectCoordinates={handleMapSelect}
                heightClass="h-72 lg:h-[320px]"
              />
            </div>
          </div>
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
