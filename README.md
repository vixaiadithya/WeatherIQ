# WeatherIQ

**WeatherIQ** is a full-stack weather intelligence web application built for the **PM Accelerator AI Engineer Internship Technical Assessment**. It delivers real-time meteorological observations, 5-day hourly and daily outlooks, historical ERA5 climate reanalysis analytics, interactive OpenStreetMap coordinate selection, SQLAlchemy CRUD persistence, and formula-safe CSV/JSON data export.

---

## Developer & Assessment Context

- **Developer:** Vijai Adithya
- **Program:** PM Accelerator — AI Engineer Internship Technical Assessment
- **About PM Accelerator:** WeatherIQ is an independent full-stack weather intelligence project developed as part of the PM Accelerator AI Engineer internship assessment.

---

## Features

- **Real-Time Weather & 5-Day Forecast:** Live temperature, apparent ("feels-like") temperature, relative humidity, wind speed & compass direction, atmospheric pressure, precipitation, day/night state, UV index, sunrise/sunset, and 120-hour hourly trends in local location time zones.
- **Location Search & Current-Location Detection:** Debounced autocomplete search for cities, supported postal codes, and direct `"lat, lon"` coordinates, plus browser Geolocation API support (`Use My Location`) with graceful permission-denied handling.
- **Interactive Map Integration:** Powered by **Leaflet** and **OpenStreetMap** with active location pins, saved-record markers, and click-anywhere-on-map coordinate inspection.
- **Historical Weather Date-Range Search:** Query historical ERA5 reanalysis data (`1940-01-01` to present, up to 90 days per request) with min/mean/max temperature summaries, Recharts visualizations, and explicit distinction from forecasts.
- **Complete Database CRUD Operations:** Create, list (with search, `query_type` filter, sorting, and pagination), inspect, partially update (auto-refreshing live weather when location or dates change while preserving existing records if upstream API calls fail), and permanently delete saved records in the configured database.
- **Location Privacy & Consent:** Never persists precise browser device coordinates automatically; requires explicit user consent (`location_consent=true`) before saving device geolocation records.
- **CSV & JSON Data Export:** Download all or selected saved weather records with unit headers and spreadsheet formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r` neutralized on strings).
- **Responsive UI, Themes & Units:** Desktop-first responsive layout (adapting smoothly to tablet and mobile), persistent dark/light theme toggle, persistent `°C`/`°F` unit conversion, skeleton loaders, and accessible error/retry states.

---

## Application Screenshots

> *Note: Automated Chrome DevTools screenshot capture was blocked in the verification environment because `DevToolsActivePort` was unavailable (`chrome://inspect/#remote-debugging` disabled). Once captured locally from `http://127.0.0.1:5173/`, add screenshots under `docs/screenshots/` and link them below:*
> - `docs/screenshots/overview_page.png` — Overview Dashboard (Hero Card, 5-Day Forecast, Recharts Hourly Trends, Interactive Map)
> - `docs/screenshots/historical_page.png` — Historical ERA5 Reanalysis View
> - `docs/screenshots/saved_records_page.png` — Saved Records CRUD & CSV/JSON Export Table
> - `docs/screenshots/about_page.png` — About & Attributions Page
> - `docs/screenshots/mobile_overview.png` — Responsive Mobile Layout

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 6, Tailwind CSS v4, Recharts 3, Leaflet, Lucide React, Axios |
| **Backend** | Python 3.13, FastAPI, Pydantic v2, Pydantic Settings, Async HTTPX, Uvicorn |
| **Database** | SQLite (local dev) & PostgreSQL via `psycopg` (production), SQLAlchemy 2.0 ORM |
| **External APIs & Maps** | Open-Meteo (Forecast, Geocoding, ERA5 Archive), OpenStreetMap Tiles |
| **Testing & Tooling** | Pytest, FastAPI TestClient, HTTPX MockTransport, ESLint 9 |

---

## Architecture Diagram

```mermaid
flowchart TD
    User["User Browser (React + Vite + Tailwind CSS)"]
    Charts["Recharts Visualizations"]
    Map["Leaflet + OpenStreetMap Tiles"]
    Proxy["Vite Dev Server Proxy (/api -> 127.0.0.1:8000)"]
    API["FastAPI Backend (/api/v1)"]
    Val["Pydantic v2 Validation & Domain Exceptions"]
    OMClient["Async OpenMeteoService (HTTPX + Bounded Retries)"]
    CRUD["RecordService & Formula-Safe ExportService"]
    DB["PostgreSQL or SQLite + SQLAlchemy 2.0 (weather_records)"]
    OpenMeteo["Open-Meteo APIs (Geocoding, Forecast, Archive)"]

    User --> Charts
    User --> Map
    User --> Proxy
    Proxy --> API
    API --> Val
    Val --> OMClient
    Val --> CRUD
    OMClient --> OpenMeteo
    CRUD --> OMClient
    CRUD --> DB
```

---

## Project Directory Structure

```text
AI engineer assessment/
├── .env.example                    # Root environment reference template
├── .gitignore                      # Ignores .env, .venv, node_modules, *.db, dist
├── README.md                       # Project documentation
├── backend/
│   ├── .env.example                # Backend environment template
│   ├── requirements.txt            # Python dependencies
│   ├── app/
│   │   ├── main.py                 # FastAPI app factory, CORS, lifespan, OpenAPI metadata
│   │   ├── core/
│   │   │   ├── config.py           # Typed Pydantic Settings
│   │   │   └── exceptions.py       # Domain exceptions & global JSON handlers
│   │   ├── db/
│   │   │   ├── base.py             # SQLAlchemy DeclarativeBase
│   │   │   └── session.py          # Engine, SQLite PRAGMA, init_db, get_db
│   │   ├── models/
│   │   │   └── weather_record.py   # WeatherRecord ORM model + CheckConstraints
│   │   ├── schemas/
│   │   │   ├── health.py           # HealthResponse schema
│   │   │   ├── weather.py          # Geocode, Current, Forecast, Historical schemas
│   │   │   └── weather_record.py   # CRUD & validation schemas
│   │   ├── services/
│   │   │   ├── open_meteo.py       # Async Open-Meteo client with retries & error mapping
│   │   │   ├── weather_codes.py    # WMO weather code descriptions
│   │   │   ├── record_service.py   # CRUD business logic & consent checks
│   │   │   └── export_service.py   # CSV (injection-safe) & JSON export builders
│   │   └── api/routes/
│   │       ├── health.py           # GET /api/v1/health
│   │       ├── weather.py          # /api/v1/weather/* endpoints
│   │       └── records.py          # /api/v1/records* CRUD & /export endpoints
│   └── tests/
│       ├── test_health.py          # Health-check smoke test
│       ├── test_database.py        # Schema init, persistence, check constraints
│       ├── test_validation.py      # Location, coordinate, query_type, date validation
│       ├── test_weather_service.py # Mocked Open-Meteo service & endpoint tests
│       └── test_records_api.py     # Full CRUD, restart persistence, consent, export tests
└── frontend/
    ├── .env.example                # Frontend Vite environment template
    ├── eslint.config.js            # ESLint 9 flat configuration
    ├── index.html                  # HTML entry point
    ├── package.json                # NPM scripts & dependencies
    ├── package-lock.json           # Locked dependency graph
    ├── vite.config.js              # Vite config, /api proxy, manualChunks
    └── src/
        ├── App.jsx                 # App shell, navigation, theme & unit persistence
        ├── index.css               # Tailwind CSS v4 & Leaflet styles
        ├── main.jsx                # React root mount
        ├── components/             # ChartsPanel, WeatherMap, LocationSearchBar, Modals, Icons
        ├── pages/                  # OverviewPage, HistoricalPage, SavedRecordsPage, AboutPage
        ├── services/api.js         # Axios client, AbortSignal support, error normalization
        └── utils/weather.js        # Unit conversion, formatting, WMO themes, date validation
```

---

## Installation Instructions

### Prerequisites
- **Python 3.11+** (verified on Python `3.13.0`)
- **Node.js 20+** and **npm 10+** (verified on Node `v22.14.0`, npm `10.9.2`)
- **Git**

### Windows (PowerShell)

```powershell
# 1. Backend setup
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env

# Run FastAPI backend
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# 2. Frontend setup (in a second terminal)
cd ..\frontend
npm install
Copy-Item .env.example .env
npm run dev
```

### macOS & Linux (bash/zsh)

```bash
# 1. Backend setup
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env

# Run FastAPI backend
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# 2. Frontend setup (in a second terminal)
cd ../frontend
npm install
cp .env.example .env
npm run dev
```

Open `http://127.0.0.1:5173/` in your browser (Swagger API docs are at `http://127.0.0.1:8000/docs`).

---

## Environment Configuration

Copy the `.env.example` templates into `.env` files (`.env` files are excluded from Git via `.gitignore`):

- **`backend/.env`** (from `backend/.env.example`):
  - `APP_NAME`, `APP_VERSION`, `ENVIRONMENT`, `DEBUG`, `API_V1_PREFIX`
  - `BACKEND_CORS_ORIGINS` (default: `http://localhost:5173,http://127.0.0.1:5173`)
  - `BACKEND_CORS_ORIGIN_REGEX` (optional regex for Vercel preview URLs)
  - `DATABASE_URL` (local default: `sqlite:///./weatheriq.db`; production PostgreSQL: `postgresql://...` normalized to `postgresql+psycopg://`)
  - `OPEN_METEO_FORECAST_URL`, `OPEN_METEO_GEOCODING_URL`, `OPEN_METEO_ARCHIVE_URL`
  - `HTTP_TIMEOUT_SECONDS`, `HTTP_MAX_RETRIES`, `HTTP_RETRY_BACKOFF_SECONDS`
- **`frontend/.env`** (from `frontend/.env.example`):
  - `VITE_BACKEND_URL` (default: `http://127.0.0.1:8000`, Vite dev proxy only)
  - `VITE_API_BASE_URL` (default: `/api/v1` in dev; `https://<render-service>.onrender.com/api/v1` in production)

---

## Production Deployment (PostgreSQL + Render + Vercel)

WeatherIQ uses **SQLite** locally and **PostgreSQL** (`psycopg[binary]`) in production so saved records persist across Render free-tier restarts and redeploys.

1. **Supabase PostgreSQL:** Open **Connect → Session pooler** in your Supabase project and copy the URI for port `5432`. Use the username and host exactly as shown. Replace the password placeholder with your URL-encoded database password and append `?sslmode=require` (or `&sslmode=require` if the URL already has query parameters). Put it only in Render's private `DATABASE_URL` or an ignored `backend/.env` for local verification. SQLAlchemy uses psycopg 3, checks pooled connections before reuse, and defaults Supabase connections to SSL. See the [Supabase connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres).
2. **Backend on Render:** Create a **Web Service** linked to this GitHub repository with:
   - **Root Directory:** `backend`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/api/v1/health`
   - **Environment Variables:** `PYTHON_VERSION=3.13.2`, `ENVIRONMENT=production`, `DEBUG=false`, `API_V1_PREFIX=/api/v1`, `DATABASE_URL=<postgres-url>`, `BACKEND_CORS_ORIGINS=https://<your-app>.vercel.app`, and optionally `BACKEND_CORS_ORIGIN_REGEX=https://.*\.vercel\.app`.
3. **Frontend on Vercel:** Import the same repository with:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Environment Variable:** `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api/v1`
4. **Update Render CORS:** Once Vercel assigns your live URL, set `BACKEND_CORS_ORIGINS` on Render to that exact `https://...` origin (no trailing slash). Apply hosting changes once approved.

### Verify Supabase before hosting

- From `backend`, start the API with `uvicorn app.main:app` after installing the requirements and setting the private `DATABASE_URL`. Startup creates missing tables from the existing model. There is no Alembic setup. It leaves existing tables and rows in place and does not copy rows from an old SQLite file.
- Request `GET /api/v1/health` and confirm HTTP 200 with `database: connected`. In Supabase Table Editor, check `public.weather_records` and its integer primary key `id`. The model has indexes on `id`, `location_name`, and `query_type`, four check constraints, and no foreign keys. Newly created PostgreSQL tables have row-level security enabled with no Data API policies. Review any pre-existing table's access settings separately.
- In WeatherIQ, save a sample current snapshot and a historical snapshot. Restart the backend, verify both rows in Supabase and on Saved Records, edit a test record, and verify the edit after a second restart. Export the sample records to CSV and JSON. Delete only the sample records and confirm their removal in Supabase.
- Saved Records is currently a shared workspace. Anyone who can reach the FastAPI endpoints can read and modify saved records, including precise locations saved with consent. Limit access or add authentication before using it with private records.

The frontend waits up to 75 seconds for an API request and retries a GET once if a gateway error occurs. The backend returns HTTP 503 when the database is unavailable.

---

## API Endpoint Documentation

### Health
- `GET /api/v1/health` — Returns API status, version, environment, UTC timestamp, and database connectivity (`SELECT 1`). Returns HTTP 503 when disconnected.

### Weather & Geocoding (`/api/v1/weather`)
- `GET /api/v1/weather/geocode?q={query}` — Searches cities, supported postal codes, or direct `"lat, lon"` strings; returns `ambiguous: true` on multiple matches and `404` when empty.
- `GET /api/v1/weather/current?lat={lat}&lon={lon}` — Real-time temperature, feels-like, humidity, wind speed/direction, precipitation, pressure, WMO weather code/condition, and `is_day`.
- `GET /api/v1/weather/forecast?lat={lat}&lon={lon}&days={1..5}` — Daily (min/max temp, condition, rain probability, sum, sunrise, sunset, UV max) and hourly series in local location timezone.
- `GET /api/v1/weather/historical?lat={lat}&lon={lon}&start_date={YYYY-MM-DD}&end_date={YYYY-MM-DD}` — Historical ERA5 reanalysis (`1940-01-01` to today, ≤ 90 days) with archive-lag detection (`404` if all days unpublished).

### Saved Records & Export (`/api/v1/records`)
- `POST /api/v1/records` — Validates location/dates, enforces `location_consent=true` when `is_precise_location=true`, fetches live Open-Meteo data, and persists to the configured database.
- `GET /api/v1/records/export?format=csv|json&ids=1,2` *(static route registered before `/{record_id}`)* — Downloads formula-safe CSV or structured JSON with unit metadata.
- `GET /api/v1/records` — Supports `page`, `page_size`, `search`, `query_type`, `sort_by`, and `sort_order`.
- `GET /api/v1/records/{record_id}` — Returns a single saved record (`404` if missing).
- `PATCH /api/v1/records/{record_id}` — Partially updates fields, validates merged state, refreshes Open-Meteo data if location/dates change, and preserves existing record on upstream failure.
- `DELETE /api/v1/records/{record_id}` — Permanently deletes a saved record.

---

## Database Schema (`weather_records`)

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `INTEGER` | Primary key, indexed |
| `location_name` | `VARCHAR(255)` | `NOT NULL`, indexed |
| `resolved_name` | `VARCHAR(255)` | Nullable |
| `country` | `VARCHAR(120)` | Nullable |
| `latitude` | `FLOAT` | `NOT NULL`, check `[-90.0, 90.0]` |
| `longitude` | `FLOAT` | `NOT NULL`, check `[-180.0, 180.0]` |
| `start_date` | `DATE` | Nullable, check `start_date <= end_date` |
| `end_date` | `DATE` | Nullable |
| `query_type` | `VARCHAR(32)` | `NOT NULL`, indexed, check `('current', 'forecast', 'historical')` |
| `weather_snapshot_json` | `JSON` | Nullable |
| `notes` | `TEXT` | Nullable |
| `created_at` | `DATETIME` | `NOT NULL` |
| `updated_at` | `DATETIME` | `NOT NULL` |

---

## Testing Instructions

```bash
# Backend unit & integration tests (34 tests)
cd backend
./.venv/Scripts/python -m pytest -v   # macOS/Linux: ./.venv/bin/python -m pytest -v

# Frontend lint & production build
cd ../frontend
npm run lint
npm run build
```

---

## Known Limitations

- **Open-Meteo ERA5 Historical Archive Delay:** Open-Meteo's historical reanalysis dataset typically lags 2–5 days behind the current UTC date. Very recent dates may return partial values (flagged in `archive_note`) or `404 historical_data_unavailable`.
- **Historical Query Window:** Individual historical queries are capped at `90` days (`MAX_HISTORICAL_RANGE_DAYS = 90`) and bounded from `1940-01-01` onward to keep payloads responsive.
- **Forecast Horizon:** Daily/hourly forecasts are scoped to `1–5` days per assessment requirements.
- **Browser Geolocation:** Requires HTTPS or `localhost`/`127.0.0.1` and user permission in the browser.

---

## Data Source Attribution

- **Weather, Historical Reanalysis & Geocoding Data:** Powered by **[Open-Meteo](https://open-meteo.com/)** (licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
- **Interactive Maps & Tiles:** Powered by **[Leaflet](https://leafletjs.com/)** and **[OpenStreetMap](https://www.openstreetmap.org/copyright)** contributors.
