import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Bookmark,
  BrainCircuit,
  CloudSun,
  Info,
  LayoutDashboard,
  Moon,
  Sun,
} from 'lucide-react';
import ErrorBoundary from './components/ErrorBoundary';
import ToastBanner from './components/ToastBanner';
import { usePersistentState } from './hooks/usePersistentState';
import { useWeatherData } from './hooks/useWeatherData';
import AboutPage from './pages/AboutPage';
import HistoricalPage from './pages/HistoricalPage';
import MlPredictionsPage from './pages/MlPredictionsPage';
import OverviewPage from './pages/OverviewPage';
import SavedRecordsPage from './pages/SavedRecordsPage';
import { listWeatherRecords } from './services/api';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard },
  { id: 'historical', label: 'Historical Weather', shortLabel: 'Historical', icon: Archive },
  { id: 'ml', label: 'ML Predictions', shortLabel: 'ML', icon: BrainCircuit },
  { id: 'saved', label: 'Saved Records', shortLabel: 'Saved', icon: Bookmark },
  { id: 'about', label: 'About', shortLabel: 'About', icon: Info },
];

const DEFAULT_LOCATION = {
  locationName: 'Chennai',
  resolvedName: 'Chennai, Tamil Nadu',
  country: 'India',
  latitude: 13.0878,
  longitude: 80.2785,
  isPreciseLocation: false,
};

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [theme, setTheme] = usePersistentState(
    'weatheriq_theme',
    'dark',
    (v) => v === 'dark' || v === 'light'
  );
  const [tempUnit, setTempUnit] = usePersistentState(
    'weatheriq_unit',
    'C',
    (v) => v === 'C' || v === 'F'
  );
  const [activeLocation, setActiveLocation] = useState(DEFAULT_LOCATION);
  const [savedRecords, setSavedRecords] = useState([]);
  const [recordsRefreshSignal, setRecordsRefreshSignal] = useState(0);
  const [toast, setToast] = useState(null);

  const overviewWeather = useWeatherData(activeLocation.latitude, activeLocation.longitude);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadSavedPins() {
      try {
        const data = await listWeatherRecords(
          { page: 1, page_size: 50 },
          { signal: controller.signal }
        );
        setSavedRecords(data.items || []);
      } catch {
        // Non-blocking for map pins
      }
    }
    loadSavedPins();
    return () => controller.abort();
  }, [recordsRefreshSignal]);

  const notify = useCallback((nextToast) => {
    setToast(nextToast);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleRecordsChanged = useCallback(() => {
    setRecordsRefreshSignal((n) => n + 1);
  }, []);

  return (
    <ErrorBoundary>
      <div className="relative min-h-screen overflow-x-hidden bg-[#f4f6fa] text-slate-900 transition-colors duration-200 dark:bg-[#0a0d12] dark:text-slate-100">
        {/* Sticky Horizontal Top Navigation (Desktop, Tablet & Mobile) */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#0a0d12]/90">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-2.5 sm:px-6 lg:px-8">
            {/* Brand */}
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="group order-1 flex min-h-[40px] items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500/20 to-cyan-500/20 text-sky-600 ring-1 ring-sky-500/25 transition group-hover:scale-105 dark:text-cyan-300">
                <CloudSun className="h-5 w-5" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                  WeatherIQ
                </span>
                <span className="hidden text-[11px] font-medium text-slate-500 sm:inline dark:text-slate-400">
                  Intelligence
                </span>
              </div>
            </button>

            {/* Right Controls: Unit Toggle + Theme Toggle */}
            <div className="order-2 flex items-center gap-2 md:order-3">
              <div
                role="group"
                aria-label="Temperature unit toggle"
                className="inline-flex rounded-full border border-slate-200/80 bg-slate-100/90 p-0.5 dark:border-white/[0.08] dark:bg-[#12161f]"
              >
                {['C', 'F'].map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setTempUnit(unit)}
                    aria-pressed={tempUnit === unit}
                    className={`min-h-[34px] min-w-[38px] rounded-full px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                      tempUnit === unit
                        ? 'bg-sky-600 text-white shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    °{unit}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-700 shadow-sm transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 dark:border-white/[0.08] dark:bg-[#12161f] dark:text-slate-200 dark:hover:border-white/20"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-amber-300" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-700" />
                )}
              </button>
            </div>

            {/* Horizontal Navigation (Row 2 on phones, centered on tablet/desktop) */}
            <nav
              aria-label="Primary navigation"
              className="order-3 grid w-full grid-cols-5 gap-1 rounded-2xl border border-slate-200/80 bg-slate-100/90 p-1 md:order-2 md:flex md:w-auto md:rounded-full dark:border-white/[0.07] dark:bg-[#12161f]"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`inline-flex min-h-[44px] md:min-h-[34px] flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-xl px-1 py-1.5 text-[10px] leading-tight font-medium transition-colors duration-150 sm:px-3.5 sm:text-xs md:rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                      isActive
                        ? 'bg-sky-600 text-white shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300 dark:ring-1 dark:ring-cyan-400/35'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-white dark:text-cyan-300' : 'opacity-75'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="max-w-full truncate sm:hidden">{item.shortLabel}</span>
                    <span className="hidden truncate sm:inline">{item.label}</span>
                    {item.id === 'saved' && savedRecords.length > 0 && (
                      <span
                        className={`hidden sm:inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none ${
                          isActive
                            ? 'bg-white/20 text-white dark:bg-cyan-400/20 dark:text-cyan-200'
                            : 'bg-slate-200/80 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                        }`}
                      >
                        {savedRecords.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </header>

        {/* Shared Content Container */}
        <main className="relative z-10 mx-auto max-w-[1360px] px-4 py-5 sm:px-6 lg:px-8">
          {activeTab === 'overview' && (
            <OverviewPage
              activeLocation={activeLocation}
              onLocationChange={setActiveLocation}
              weatherState={overviewWeather}
              tempUnit={tempUnit}
              theme={theme}
              savedRecords={savedRecords}
              onRecordSaved={handleRecordsChanged}
              onNotify={notify}
            />
          )}

          {activeTab === 'historical' && (
            <HistoricalPage
              activeLocation={activeLocation}
              onLocationChange={setActiveLocation}
              tempUnit={tempUnit}
              theme={theme}
              onRecordSaved={handleRecordsChanged}
              onNotify={notify}
            />
          )}

          {activeTab === 'ml' && (
            <MlPredictionsPage tempUnit={tempUnit} theme={theme} />
          )}

          {activeTab === 'saved' && (
            <SavedRecordsPage
              tempUnit={tempUnit}
              refreshSignal={recordsRefreshSignal}
              onRecordsChanged={handleRecordsChanged}
              onNotify={notify}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'about' && <AboutPage />}
        </main>

        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </div>
    </ErrorBoundary>
  );
}
