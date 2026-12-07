import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteWeatherRecord,
  downloadRecordsExport,
  isRequestCanceled,
  listWeatherRecords,
  updateWeatherRecord,
} from '../services/api';
import { formatTemp } from '../utils/weather';

function RecordDetailModal({ record, tempUnit, onClose }) {
  if (!record) return null;
  const snapshot = record.weather_snapshot_json || {};

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div>
            <h2 id="detail-modal-title" className="text-lg font-semibold text-slate-900 dark:text-white">
              {record.resolved_name || record.location_name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Record #{record.id} · Mode: <span className="capitalize">{record.query_type}</span>
              {record.country ? ` · ${record.country}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close record details"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 text-sm">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
            <p className="text-xs uppercase text-slate-500">Coordinates</p>
            <p className="mt-1 font-mono text-slate-900 dark:text-slate-100">
              {record.latitude.toFixed(4)}, {record.longitude.toFixed(4)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
            <p className="text-xs uppercase text-slate-500">Date Range</p>
            <p className="mt-1 text-slate-900 dark:text-slate-100">
              {record.start_date && record.end_date
                ? `${record.start_date} → ${record.end_date}`
                : 'Point-in-time / default horizon'}
            </p>
          </div>
        </div>

        {record.notes && (
          <div className="mt-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800">
            <p className="text-xs uppercase text-slate-500">Notes</p>
            <p className="mt-1 whitespace-pre-wrap text-slate-800 dark:text-slate-200">
              {record.notes}
            </p>
          </div>
        )}

        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Stored Weather Snapshot ({snapshot.data_source || 'Open-Meteo'})
          </h3>

          {record.query_type === 'current' ? (
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 text-sm">
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <span className="text-xs text-slate-500">Temperature</span>
                <p className="font-semibold">{formatTemp(snapshot.temperature_c, tempUnit)}</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <span className="text-xs text-slate-500">Feels Like</span>
                <p className="font-semibold">{formatTemp(snapshot.feels_like_c, tempUnit)}</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <span className="text-xs text-slate-500">Condition</span>
                <p className="font-semibold">{snapshot.condition || '—'}</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <span className="text-xs text-slate-500">Humidity</span>
                <p className="font-semibold">{snapshot.humidity_percent ?? '—'}%</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <span className="text-xs text-slate-500">Wind</span>
                <p className="font-semibold">{snapshot.wind_speed_kmh ?? '—'} km/h</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <span className="text-xs text-slate-500">Pressure</span>
                <p className="font-semibold">{snapshot.pressure_hpa ?? '—'} hPa</p>
              </div>
            </div>
          ) : Array.isArray(snapshot.daily) ? (
            <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 dark:bg-slate-950/60">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Condition</th>
                    <th className="px-3 py-2">Min</th>
                    <th className="px-3 py-2">Max</th>
                    <th className="px-3 py-2">Precip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {snapshot.daily.map((d) => (
                    <tr key={d.date}>
                      <td className="px-3 py-2 font-mono">{d.date}</td>
                      <td className="px-3 py-2">{d.condition}</td>
                      <td className="px-3 py-2 font-mono">{formatTemp(d.temp_min_c, tempUnit)}</td>
                      <td className="px-3 py-2 font-mono">{formatTemp(d.temp_max_c, tempUnit)}</td>
                      <td className="px-3 py-2 font-mono">
                        {d.precipitation_sum_mm ?? '—'} mm
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">No weather snapshot details recorded.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function EditRecordModal({ record, saving, onClose, onSave }) {
  const [locationName, setLocationName] = useState(record?.location_name || '');
  const [queryType, setQueryType] = useState(record?.query_type || 'current');
  const [startDate, setStartDate] = useState(record?.start_date || '');
  const [endDate, setEndDate] = useState(record?.end_date || '');
  const [notes, setNotes] = useState(record?.notes || '');

  if (!record) return null;

  function handleSubmit(event) {
    event.preventDefault();
    const payload = {
      location_name: locationName.trim(),
      query_type: queryType,
      notes: notes.trim() || null,
    };

    if (queryType === 'current') {
      payload.start_date = null;
      payload.end_date = null;
    } else if (startDate || endDate) {
      payload.start_date = startDate || null;
      payload.end_date = endDate || null;
    } else if (queryType === 'forecast') {
      payload.start_date = null;
      payload.end_date = null;
    }

    onSave(record.id, payload);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <h2 id="edit-modal-title" className="text-lg font-semibold text-slate-900 dark:text-white">
            Edit Record #{record.id}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <p className="rounded-xl bg-sky-50 p-3 text-xs text-sky-900 dark:bg-sky-950/50 dark:text-sky-200">
            Changing the location, mode, or dates automatically fetches fresh Open-Meteo data. If the
            request fails, your existing record remains unchanged.
          </p>

          <div>
            <label htmlFor="edit-loc" className="block text-xs font-medium uppercase text-slate-500">
              Location Name
            </label>
            <input
              id="edit-loc"
              type="text"
              required
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label htmlFor="edit-type" className="block text-xs font-medium uppercase text-slate-500">
              Query Type
            </label>
            <select
              id="edit-type"
              value={queryType}
              onChange={(e) => setQueryType(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="current">Current</option>
              <option value="forecast">Forecast</option>
              <option value="historical">Historical</option>
            </select>
          </div>

          {queryType !== 'current' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-start" className="block text-xs font-medium uppercase text-slate-500">
                  Start Date {queryType === 'forecast' ? '(Optional)' : ''}
                </label>
                <input
                  id="edit-start"
                  type="date"
                  required={queryType === 'historical'}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label htmlFor="edit-end" className="block text-xs font-medium uppercase text-slate-500">
                  End Date {queryType === 'forecast' ? '(Optional)' : ''}
                </label>
                <input
                  id="edit-end"
                  type="date"
                  required={queryType === 'historical'}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="edit-notes" className="block text-xs font-medium uppercase text-slate-500">
              Notes
            </label>
            <textarea
              id="edit-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function SavedRecordsPage({ tempUnit, refreshSignal, onRecordsChanged, onNotify }) {
  const [records, setRecords] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [queryTypeFilter, setQueryTypeFilter] = useState('');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortOrder, setSortOrder] = useState('desc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [viewingRecord, setViewingRecord] = useState(null);
  const [editingRecord, setEditingRecord] = useState(null);
  const [deletingRecord, setDeletingRecord] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [localReload, setLocalReload] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchRecords() {
      setLoading(true);
      setError(null);
      try {
        const data = await listWeatherRecords(
          {
            page,
            page_size: 10,
            search: debouncedSearch || undefined,
            query_type: queryTypeFilter || undefined,
            sort_by: sortBy,
            sort_order: sortOrder,
          },
          { signal: controller.signal }
        );
        setRecords(data.items || []);
        setTotal(data.total || 0);
        setTotalPages(data.total_pages || 1);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        setError(err.message);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    fetchRecords();
    return () => controller.abort();
  }, [page, debouncedSearch, queryTypeFilter, sortBy, sortOrder, refreshSignal, localReload]);

  function toggleSelectAll() {
    if (selectedIds.length === records.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(records.map((r) => r.id));
    }
  }

  function toggleSelectOne(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSaveEdit(recordId, payload) {
    setSavingEdit(true);
    try {
      const updated = await updateWeatherRecord(recordId, payload);
      setEditingRecord(null);
      setLocalReload((n) => n + 1);
      onRecordsChanged();
      onNotify({
        type: 'success',
        title: 'Record Updated',
        message: `Updated #${updated.id} (${updated.resolved_name || updated.location_name}).`,
      });
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Update Failed',
        message: err.message,
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingRecord) return;
    setDeleting(true);
    try {
      await deleteWeatherRecord(deletingRecord.id);
      const deletedId = deletingRecord.id;
      setSelectedIds((prev) => prev.filter((id) => id !== deletedId));
      setDeletingRecord(null);
      if (records.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        setLocalReload((n) => n + 1);
      }
      onRecordsChanged();
      onNotify({
        type: 'success',
        title: 'Record Deleted',
        message: `Permanently deleted record #${deletedId}.`,
      });
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Delete Failed',
        message: err.message,
      });
    } finally {
      setDeleting(false);
    }
  }

  async function handleExport(format) {
    setExporting(true);
    try {
      const idsToExport = selectedIds.length > 0 ? selectedIds : null;
      const filename = await downloadRecordsExport(format, idsToExport);
      onNotify({
        type: 'success',
        title: 'Export Ready',
        message: `Downloaded ${filename}${idsToExport ? ` (${idsToExport.length} selected)` : ' (all records)'}.`,
      });
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Export Failed',
        message: err.message,
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Saved Weather Records
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage persisted weather queries, inspect stored snapshots, and export CSV or JSON data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting || total === 0}
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4 text-sky-500" />
            {selectedIds.length > 0 ? `Export Selected CSV (${selectedIds.length})` : 'Export CSV'}
          </button>
          <button
            type="button"
            disabled={exporting || total === 0}
            onClick={() => handleExport('json')}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-3.5 py-2 text-sm font-medium text-white shadow-sm hover:bg-sky-500 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {selectedIds.length > 0 ? `Export Selected JSON (${selectedIds.length})` : 'Export JSON'}
          </button>
        </div>
      </div>

      {/* Filters & Sorting Bar */}
      <section className="grid gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="relative lg:col-span-5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            aria-label="Search saved records"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Filter by city, region, or country..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="lg:col-span-3">
          <select
            aria-label="Filter by query type"
            value={queryTypeFilter}
            onChange={(e) => {
              setPage(1);
              setQueryTypeFilter(e.target.value);
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">All Query Modes</option>
            <option value="current">Current</option>
            <option value="forecast">Forecast</option>
            <option value="historical">Historical</option>
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label="Sort records by"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="created_at">Created Date</option>
            <option value="updated_at">Updated Date</option>
            <option value="location_name">Location</option>
            <option value="start_date">Start Date</option>
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label="Sort direction"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-2xl border border-rose-500/30 bg-rose-50 p-4 text-sm text-rose-900 dark:bg-rose-950/50 dark:text-rose-100"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setLocalReload((n) => n + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Records Table */}
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
        {loading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
            ))}
          </div>
        ) : records.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-base font-medium text-slate-900 dark:text-white">
              No saved weather records found
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Save a live forecast from Overview or a historical range from Historical Weather to
              see records here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500 dark:bg-slate-950/50 dark:text-slate-400">
                <tr>
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all records on page"
                      checked={records.length > 0 && selectedIds.length === records.length}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                  </th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Date Range</th>
                  <th className="px-4 py-3">Weather Summary</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {records.map((rec) => {
                  const snap = rec.weather_snapshot_json || {};
                  const summaryText =
                    rec.query_type === 'current'
                      ? `${formatTemp(snap.temperature_c, tempUnit)} · ${snap.condition || '—'}`
                      : Array.isArray(snap.daily) && snap.daily.length > 0
                        ? `${snap.daily.length} day(s) · ${snap.daily[0].condition}`
                        : '—';
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select record ${rec.id}`}
                          checked={selectedIds.includes(rec.id)}
                          onChange={() => toggleSelectOne(rec.id)}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {rec.resolved_name || rec.location_name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {rec.country ? `${rec.country} · ` : ''}
                          <span className="font-mono">
                            {rec.latitude.toFixed(2)}, {rec.longitude.toFixed(2)}
                          </span>
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-full bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium capitalize text-sky-700 dark:text-sky-300">
                          {rec.query_type}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {rec.start_date && rec.end_date
                          ? `${rec.start_date} → ${rec.end_date}`
                          : 'Default'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                        {summaryText}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {rec.notes || '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingRecord(rec)}
                            aria-label={`View record ${rec.id}`}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-sky-600 dark:hover:bg-slate-800"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingRecord(rec)}
                            aria-label={`Edit record ${rec.id}`}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-amber-600 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingRecord(rec)}
                            aria-label={`Delete record ${rec.id}`}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>
            Showing page {page} of {totalPages} ({total} total record{total === 1 ? '' : 's'})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      <RecordDetailModal
        record={viewingRecord}
        tempUnit={tempUnit}
        onClose={() => setViewingRecord(null)}
      />

      <EditRecordModal
        key={editingRecord?.id || 'none'}
        record={editingRecord}
        saving={savingEdit}
        onClose={() => setEditingRecord(null)}
        onSave={handleSaveEdit}
      />

      {/* Delete Confirmation Modal */}
      {deletingRecord && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h2 id="delete-modal-title" className="text-lg font-semibold text-slate-900 dark:text-white">
              Delete Weather Record?
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold">
                {deletingRecord.resolved_name || deletingRecord.location_name}
              </span>{' '}
              (#{deletingRecord.id})? This action cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingRecord(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
