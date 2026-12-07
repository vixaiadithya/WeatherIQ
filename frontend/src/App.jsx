import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Bookmark,
  CloudSun,
  Info,
  LayoutDashboard,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import ErrorBoundary from './components/ErrorBoundary';
import ToastBanner from './components/ToastBanner';
import { usePersistentState } from './hooks/usePersistentState';
import { useWeatherData } from './hooks/useWeatherData';
import AboutPage from './pages/AboutPage';
import HistoricalPage from './pages/HistoricalPage';
import OverviewPage from './pages/OverviewPage';
import SavedRecordsPage from './pages/SavedRecordsPage';
import { listWeatherRecords } from './services/api';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'historical', label: 'Historical Weather', icon: Archive },
  { id: 'saved', label: 'Saved Records', icon: Bookmark },
  { id: 'about', label: 'About', icon: Info },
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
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
      <div className="min-h-screen bg-slate-100 text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100">
        {/* Sticky Top Navigation */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="flex items-center gap-3 text-left"
            >
              <div className="rounded-xl bg-sky-500/15 p-2 text-sky-600 dark:text-sky-400">
                <CloudSun className="h-6 w-6" />
              </div>
              <div>
                <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  WeatherIQ
                </span>
                <span className="hidden pl-2 text-xs text-slate-500 sm:inline dark:text-slate-400">
                  Weather Intelligence
                </span>
              </div>
            </button>

            {/* Desktop Nav */}
            <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                      isActive
                        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                    {item.id === 'saved' && savedRecords.length > 0 && (
                      <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-300">
                        {savedRecords.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Controls: Unit Toggle, Theme Toggle, Mobile Hamburger */}
            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Temperature unit toggle"
                className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900"
              >
                {['C', 'F'].map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setTempUnit(unit)}
                    aria-pressed={tempUnit === unit}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      tempUnit === unit
                        ? 'bg-white text-sky-600 shadow-sm dark:bg-slate-800 dark:text-sky-400'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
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
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setMobileNavOpen((o) => !o)}
                aria-label="Toggle navigation menu"
                aria-expanded={mobileNavOpen}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-700 lg:hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Mobile Drawer */}
          {mobileNavOpen && (
            <nav
              aria-label="Mobile navigation"
              className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden dark:border-slate-800 dark:bg-slate-950"
            >
              <div className="flex flex-col gap-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`inline-flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium ${
                        isActive
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          )}
        </header>

        {/* Main Workspace */}
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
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

          {activeTab === 'saved' && (
            <SavedRecordsPage
              tempUnit={tempUnit}
              refreshSignal={recordsRefreshSignal}
              onRecordsChanged={handleRecordsChanged}
              onNotify={notify}
            />
          )}

          {activeTab === 'about' && <AboutPage />}
        </main>

        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </div>
    </ErrorBoundary>
  );
}
