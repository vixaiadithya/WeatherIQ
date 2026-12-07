import { CloudSun, Code2, Database, Globe2, Layers, ShieldCheck } from 'lucide-react';

const STACK_ITEMS = [
  {
    title: 'Frontend Interface',
    detail: 'React.js 19, Vite 6, Tailwind CSS v4, Lucide Icons, Recharts',
    icon: Layers,
  },
  {
    title: 'Backend API',
    detail: 'Python 3.13, FastAPI, Pydantic v2 validation, Async HTTPX',
    icon: Code2,
  },
  {
    title: 'Persistence & Export',
    detail: 'SQLite with SQLAlchemy 2.0 ORM, Formula-safe CSV & JSON exports',
    icon: Database,
  },
  {
    title: 'Geospatial & Weather',
    detail: 'Open-Meteo Forecast/Archive/Geocoding APIs, Leaflet & OpenStreetMap',
    icon: Globe2,
  },
];

export default function AboutPage() {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-sky-500/15 p-3 text-sky-600 dark:text-sky-400">
            <CloudSun className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              WeatherIQ
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Full-Stack Weather Intelligence &amp; Climate Analytics Platform
            </p>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          WeatherIQ is a full-stack weather intelligence web application developed for the PM
          Accelerator AI Engineer Internship technical assessment. It combines real-time meteorological
          observations, 5-day hourly and daily outlooks, historical ERA5 reanalysis analytics,
          interactive OpenStreetMap coordinate selection, SQLite CRUD persistence, and formula-safe
          CSV/JSON data export.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Developer &amp; Assessment Context
          </h2>
          <dl className="mt-4 space-y-4 text-sm">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Developer Name
              </dt>
              <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                Vijai Adithya
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                PM Accelerator Overview
              </dt>
              <dd className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                WeatherIQ is an independent full-stack weather intelligence project developed as
                part of the PM Accelerator AI Engineer internship assessment.
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Privacy &amp; Data Integrity
          </h2>
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-50/70 p-4 text-sm text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <p className="leading-relaxed">
              WeatherIQ never persists precise browser geolocation coordinates automatically.
              Saving device coordinates requires explicit user confirmation, and all exported CSV
              files neutralize spreadsheet formula-injection prefixes.
            </p>
          </div>
        </section>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STACK_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <Icon className="h-5 w-5 text-sky-500" aria-hidden="true" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                {item.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {item.detail}
              </p>
            </div>
          );
        })}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Data Sources &amp; Attributions
        </h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
          <li>
            <strong>Weather, Historical ERA5 Reanalysis &amp; Geocoding:</strong> Powered by{' '}
            <a
              href="https://open-meteo.com/"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-sky-600 underline hover:text-sky-500 dark:text-sky-400"
            >
              Open-Meteo.com
            </a>{' '}
            (CC BY 4.0).
          </li>
          <li>
            <strong>Interactive Mapping &amp; Tiles:</strong> Powered by{' '}
            <a
              href="https://leafletjs.com/"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-sky-600 underline hover:text-sky-500 dark:text-sky-400"
            >
              Leaflet
            </a>{' '}
            and{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-sky-600 underline hover:text-sky-500 dark:text-sky-400"
            >
              OpenStreetMap
            </a>{' '}
            contributors.
          </li>
        </ul>
      </section>
    </div>
  );
}
