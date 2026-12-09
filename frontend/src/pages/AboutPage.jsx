import {
  CloudSun,
  Code2,
  Database,
  Globe2,
  Layers,
  MapPin,
  Search,
  ShieldCheck,
} from 'lucide-react';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Find a location',
    description:
      'Search by city, postal code, or coordinates, or request an explicit browser geolocation lookup.',
    icon: Search,
  },
  {
    step: '02',
    title: 'Inspect live or historical weather',
    description:
      'Review current conditions, 5-day outlooks, hourly timelines, or multi-day ERA5 archive telemetry.',
    icon: MapPin,
  },
  {
    step: '03',
    title: 'Save or export records',
    description:
      'Persist annotated snapshots to the database with consent, and export filtered or selected rows to CSV or JSON.',
    icon: Database,
  },
];

const STACK_ITEMS = [
  {
    title: 'Frontend Interface',
    detail: 'React 19, Vite 6, Tailwind CSS 4, Recharts 3, Lucide Icons',
    icon: Layers,
  },
  {
    title: 'Backend API',
    detail: 'Python 3.13, FastAPI, Pydantic v2, Async HTTPX',
    icon: Code2,
  },
  {
    title: 'Persistence & Export',
    detail: 'PostgreSQL or SQLite, SQLAlchemy 2.0 ORM, Formula-safe CSV & JSON exports',
    icon: Database,
  },
  {
    title: 'Geospatial & Telemetry',
    detail: 'Open-Meteo Forecast/Archive/Geocoding APIs, Leaflet 1.9 & OpenStreetMap',
    icon: Globe2,
  },
];

const ATTRIBUTIONS = [
  {
    name: 'Open-Meteo',
    description: 'Forecast, Historical Weather Archive (ERA5), and Geocoding APIs.',
    href: 'https://open-meteo.com/',
  },
  {
    name: 'OpenStreetMap & Leaflet',
    description: 'Interactive map tiles and geospatial marker layers.',
    href: 'https://www.openstreetmap.org/copyright',
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="wq-card p-6 sm:p-8">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-500/20 bg-cyan-50 text-cyan-700 dark:bg-cyan-500/10 dark:text-cyan-300">
            <CloudSun className="h-5 w-5" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              About WeatherIQ
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              WeatherIQ pairs real-time Open-Meteo forecasts and ERA5 historical archives with an
              annotated records workspace built for quick inspection, comparison, and portable export.
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          {WORKFLOW_STEPS.map((item) => {
            const StepIcon = item.icon;
            return (
              <div
                key={item.step}
                className="wq-card-subtle flex flex-col gap-2 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wider text-cyan-600 dark:text-cyan-400">
                    STEP {item.step}
                  </span>
                  <StepIcon className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {item.title}
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="wq-card flex flex-col justify-between p-6">
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Developer & Project Context
            </h2>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Developed by Vijai Adithya
            </p>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              WeatherIQ is an independent full-stack weather intelligence project developed as part of
              the PM Accelerator AI Engineer internship assessment.
            </p>
          </div>
        </div>

        <div className="wq-card p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              <ShieldCheck className="h-4.5 w-4.5" />
            </div>
            <div className="space-y-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Privacy & Consent Controls
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Browser geolocation runs only when you click Use My Location. Nothing is written to
                the WeatherIQ database unless you submit a save dialog with explicit storage
                consent checked.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="wq-card p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Technical Stack
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {STACK_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="wq-card-subtle flex items-start gap-3 p-4"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-white/[0.05] dark:text-slate-300">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="wq-card p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Data & Map Attributions
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ATTRIBUTIONS.map((source) => (
            <a
              key={source.name}
              href={source.href}
              target="_blank"
              rel="noopener noreferrer"
              className="wq-card-subtle block p-4 transition hover:border-cyan-500/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <span className="text-sm font-semibold text-cyan-700 dark:text-cyan-300">
                {source.name}
              </span>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {source.description}
              </p>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
