import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  Database,
  Download,
  Eye,
  FilterX,
  History,
  Loader2,
  MapPin,
  Pencil,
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
import {
  formatShortDate,
  formatTemp,
  getUtcTodayIso,
  HISTORICAL_MIN_DATE,
  validateHistoricalDates,
} from '../utils/weather';

const QUERY_TYPE_LABELS = {
  current: 'Current',
  forecast: 'Forecast',
  historical: 'Historical',
};

const QUERY_TYPE_BADGES = {
  current:
    'border-cyan-500/25 bg-cyan-50 text-cyan-700 dark:bg-cyan-500/10 dark:text-cyan-300',
  forecast:
    'border-amber-500/25 bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  historical:
    'border-violet-500/25 bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
};

function formatSavedTimestamp(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function summarizeSnapshot(record, tempUnit) {
  const snapshot = record?.weather_snapshot_json;
  if (!snapshot) {
    return { primary: 'No snapshot payload', secondary: '—' };
  }

  if (record.query_type === 'current') {
    const temp = formatTemp(snapshot.temperature_c, tempUnit);
    const wind =
      snapshot.wind_speed_kmh !== null && snapshot.wind_speed_kmh !== undefined
        ? `${Math.round(snapshot.wind_speed_kmh)} km/h wind`
        : null;
    const humidity =
      snapshot.humidity_percent !== null && snapshot.humidity_percent !== undefined
        ? `${Math.round(snapshot.humidity_percent)}% humidity`
        : null;
    return {
      primary: `${temp} · ${snapshot.condition || 'Current observation'}`,
      secondary: [humidity, wind].filter(Boolean).join(' · ') || snapshot.timezone || '—',
    };
  }

  const daily = Array.isArray(snapshot.daily) ? snapshot.daily : [];
  if (daily.length === 0) {
    return {
      primary: QUERY_TYPE_LABELS[record.query_type] || 'Snapshot',
      secondary: snapshot.timezone || '—',
    };
  }

  const mins = daily.map((d) => d.temp_min_c).filter((v) => v !== null && v !== undefined);
  const maxs = daily.map((d) => d.temp_max_c).filter((v) => v !== null && v !== undefined);
  const precips = daily
    .map((d) => d.precipitation_sum_mm)
    .filter((v) => v !== null && v !== undefined);

  const low = mins.length > 0 ? formatTemp(Math.min(...mins), tempUnit) : '—';
  const high = maxs.length > 0 ? formatTemp(Math.max(...maxs), tempUnit) : '—';
  const totalRain = precips.reduce((sum, val) => sum + Number(val), 0);

  return {
    primary: `${low} – ${high}`,
    secondary: `${daily.length} day${daily.length === 1 ? '' : 's'} · ${totalRain.toFixed(1)} mm precip`,
  };
}

function useModalAccessibility(isOpen, onClose, initialFocusRef, disabled = false) {
  useEffect(() => {
    if (!isOpen) return undefined;

    const opener =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusTimer = window.requestAnimationFrame(() => {
      initialFocusRef.current?.focus();
    });

    function handleKeyDown(event) {
      if (event.key === 'Escape' && !disabled) {
        event.preventDefault();
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      if (opener && typeof opener.focus === 'function') {
        window.requestAnimationFrame(() => opener.focus());
      }
    };
  }, [isOpen, onClose, initialFocusRef, disabled]);
}

function RecordDetailModal({ record, tempUnit, onClose }) {
  const closeButtonRef = useRef(null);
  useModalAccessibility(Boolean(record), onClose, closeButtonRef, false);

  if (!record) return null;

  const snapshot = record.weather_snapshot_json || {};
  const daily = Array.isArray(snapshot.daily) ? snapshot.daily : [];
  const summary = summarizeSnapshot(record, tempUnit);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="wq-card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-white/[0.08]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-400">#{record.id}</span>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                  QUERY_TYPE_BADGES[record.query_type] || QUERY_TYPE_BADGES.current
                }`}
              >
                {QUERY_TYPE_LABELS[record.query_type] || record.query_type}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Saved {formatSavedTimestamp(record.created_at)}
              </span>
            </div>
            <h2
              id="record-detail-title"
              className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white"
            >
              {record.resolved_name || record.location_name}
              {record.country ? `, ${record.country}` : ''}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Query: &ldquo;{record.location_name}&rdquo; · {record.latitude.toFixed(4)}°,{' '}
              {record.longitude.toFixed(4)}°
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close record details"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4 overflow-y-auto pr-1">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="wq-card-subtle p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Date Scope
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
                {record.start_date && record.end_date
                  ? `${formatShortDate(record.start_date)} → ${formatShortDate(record.end_date)}`
                  : 'Single point observation'}
              </p>
            </div>
            <div className="wq-card-subtle p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Weather Summary
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
                {summary.primary}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {summary.secondary}
              </p>
            </div>
          </div>

          {record.notes && (
            <div className="wq-card-subtle p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Saved Notes
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
                {record.notes}
              </p>
            </div>
          )}

          {record.query_type === 'current' && (
            <div className="wq-card-subtle grid grid-cols-2 gap-3 p-4 text-xs sm:grid-cols-4">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Feels like</p>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {formatTemp(snapshot.feels_like_c, tempUnit)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Humidity</p>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {snapshot.humidity_percent ?? '—'}%
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Wind</p>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {snapshot.wind_speed_kmh ?? '—'} km/h
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Pressure</p>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {snapshot.pressure_hpa ?? '—'} hPa
                </p>
              </div>
            </div>
          )}

          {daily.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-white/[0.08]">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-white/[0.03] dark:text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2.5">Date</th>
                    <th className="px-3.5 py-2.5">Condition</th>
                    <th className="px-3.5 py-2.5">Range</th>
                    <th className="px-3.5 py-2.5">Precip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {daily.map((day) => (
                    <tr key={day.date}>
                      <td className="px-3.5 py-2 font-medium text-slate-900 dark:text-white">
                        {formatShortDate(day.date)}
                      </td>
                      <td className="px-3.5 py-2 text-slate-600 dark:text-slate-300">
                        {day.condition}
                      </td>
                      <td className="px-3.5 py-2 tabular-nums">
                        <span className="text-amber-600 dark:text-amber-300">
                          {formatTemp(day.temp_max_c, tempUnit)}
                        </span>
                        <span className="mx-1 text-slate-400">/</span>
                        <span className="text-violet-600 dark:text-violet-300">
                          {formatTemp(day.temp_min_c, tempUnit)}
                        </span>
                      </td>
                      <td className="px-3.5 py-2 tabular-nums text-cyan-600 dark:text-cyan-300">
                        {day.precipitation_sum_mm !== null && day.precipitation_sum_mm !== undefined
                          ? `${day.precipitation_sum_mm} mm`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-white/[0.08] dark:text-slate-400">
          <span>{snapshot.data_source || 'Open-Meteo'}</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/[0.06]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function EditRecordModal({ record, saving, onClose, onSave }) {
  const [locationName, setLocationName] = useState(record.location_name || '');
  const [startDate, setStartDate] = useState(record.start_date || '');
  const [endDate, setEndDate] = useState(record.end_date || '');
  const [notes, setNotes] = useState(record.notes || '');
  const [validationError, setValidationError] = useState(null);
  const locationInputRef = useRef(null);

  useModalAccessibility(true, onClose, locationInputRef, saving);

  const isHistorical = record.query_type === 'historical';

  async function handleSubmit(e) {
    e.preventDefault();
    const cleanedLocation = locationName.trim();
    if (!cleanedLocation) {
      setValidationError('Location name cannot be empty.');
      return;
    }

    if (isHistorical) {
      const dateErr = validateHistoricalDates(startDate, endDate);
      if (dateErr) {
        setValidationError(dateErr);
        return;
      }
    }

    setValidationError(null);
    const payload = {
      location_name: cleanedLocation,
      notes: notes.trim() ? notes.trim() : null,
    };

    if (isHistorical) {
      payload.start_date = startDate;
      payload.end_date = endDate;
    }

    await onSave(record.id, payload);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-record-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="wq-card w-full max-w-lg p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-white/[0.08]">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
              Edit Record #{record.id}
            </span>
            <h2
              id="edit-record-title"
              className="mt-1 text-lg font-bold text-slate-900 dark:text-white"
            >
              {record.resolved_name || record.location_name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {QUERY_TYPE_LABELS[record.query_type]} snapshot · Saved{' '}
              {formatSavedTimestamp(record.created_at)}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close edit dialog"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {validationError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
              {validationError}
            </div>
          )}

          <div>
            <label
              htmlFor="edit-location-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Location Name
            </label>
            <input
              ref={locationInputRef}
              id="edit-location-name"
              type="text"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              maxLength={255}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 dark:border-white/10 dark:bg-[#0d1118] dark:text-white"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Changing the location or dates re-fetches verified Open-Meteo weather data before saving.
            </p>
          </div>

          {isHistorical && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-start-date"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Start Date
                </label>
                <input
                  id="edit-start-date"
                  type="date"
                  min={HISTORICAL_MIN_DATE}
                  max={getUtcTodayIso()}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-white/10 dark:bg-[#0d1118] dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-end-date"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  End Date
                </label>
                <input
                  id="edit-end-date"
                  type="date"
                  min={HISTORICAL_MIN_DATE}
                  max={getUtcTodayIso()}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-white/10 dark:bg-[#0d1118] dark:text-white"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="edit-record-notes"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Notes
            </label>
            <textarea
              id="edit-record-notes"
              rows={3}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add observations or assessment annotations..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 dark:border-white/10 dark:bg-[#0d1118] dark:text-white"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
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

function DeleteRecordModal({ record, deleting, onClose, onConfirm }) {
  const cancelButtonRef = useRef(null);
  useModalAccessibility(Boolean(record), onClose, cancelButtonRef, deleting);

  if (!record) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-record-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onClose();
      }}
    >
      <div className="wq-card w-full max-w-md p-6 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h2
              id="delete-record-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              Delete saved record #{record.id}?
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Permanently remove{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                {record.resolved_name || record.location_name}
              </span>{' '}
              ({QUERY_TYPE_LABELS[record.query_type]} · saved{' '}
              {formatSavedTimestamp(record.created_at)}) from WeatherIQ. This cannot be undone.
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-rose-500 disabled:opacity-50"
          >
            {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete Record
          </button>
        </div>
      </div>
    </div>
  );
}

export default function SavedRecordsPage({
  tempUnit = 'C',
  refreshSignal = 0,
  onRecordsChanged,
  onNotify,
  onNavigateTab,
}) {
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

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      queryTypeFilter ||
      sortBy !== 'created_at' ||
      sortOrder !== 'desc'
  );

  function handleClearFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setQueryTypeFilter('');
    setSortBy('created_at');
    setSortOrder('desc');
    setPage(1);
  }

  function toggleSelectAll() {
    if (records.length === 0) return;
    const pageIds = records.map((r) => r.id);
    const allCurrentSelected = pageIds.every((id) => selectedIds.includes(id));
    if (allCurrentSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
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
      onRecordsChanged?.();
      onNotify?.({
        type: 'success',
        title: 'Record Updated',
        message: `Updated #${updated.id} (${updated.resolved_name || updated.location_name}).`,
      });
    } catch (err) {
      onNotify?.({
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
      onRecordsChanged?.();
      onNotify?.({
        type: 'success',
        title: 'Record Deleted',
        message: `Permanently deleted record #${deletedId}.`,
      });
    } catch (err) {
      onNotify?.({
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
      onNotify?.({
        type: 'success',
        title: 'Export Ready',
        message: `Downloaded ${filename}${
          idsToExport ? ` (${idsToExport.length} selected)` : ' (all saved records)'
        }.`,
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        title: 'Export Failed',
        message: err.message,
      });
    } finally {
      setExporting(false);
    }
  }

  const allOnPageSelected =
    records.length > 0 && records.every((record) => selectedIds.includes(record.id));
  const exportScopeCount = selectedIds.length;
  const csvLabel =
    exportScopeCount > 0
      ? `Export ${exportScopeCount} selected (CSV)`
      : 'Export all records (CSV)';
  const jsonLabel =
    exportScopeCount > 0
      ? `Export ${exportScopeCount} selected (JSON)`
      : 'Export all records (JSON)';

  return (
    <div className="space-y-5">
      {/* Header + Export Controls */}
      <section className="wq-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                Saved Weather Records
              </h1>
              {!loading && (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                  {total} {total === 1 ? 'record' : 'records'}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Review persisted snapshots, update annotations or date windows, and export to CSV or
              JSON.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {exportScopeCount > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
              >
                Clear selection ({exportScopeCount})
              </button>
            )}
            <button
              type="button"
              disabled={exporting || total === 0}
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
            >
              <Download className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
              {csvLabel}
            </button>
            <button
              type="button"
              disabled={exporting || total === 0}
              onClick={() => handleExport('json')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
            >
              <Download className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
              {jsonLabel}
            </button>
          </div>
        </div>

        {/* Filter & Sort Toolbar */}
        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2 lg:grid-cols-12 dark:border-white/[0.08]">
          <div className="lg:col-span-5">
            <label
              htmlFor="records-search"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Search location or notes
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="records-search"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="City, resolved name, or note text..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#0d1118] dark:text-white dark:focus:bg-[#111622]"
              />
            </div>
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="records-mode-filter"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Query Mode
            </label>
            <select
              id="records-mode-filter"
              value={queryTypeFilter}
              onChange={(e) => {
                setPage(1);
                setQueryTypeFilter(e.target.value);
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-white/10 dark:bg-[#0d1118] dark:text-white"
            >
              <option value="">All modes</option>
              <option value="current">Current</option>
              <option value="forecast">Forecast</option>
              <option value="historical">Historical</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="records-sort-by"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Sort By
            </label>
            <select
              id="records-sort-by"
              value={sortBy}
              onChange={(e) => {
                setPage(1);
                setSortBy(e.target.value);
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-white/10 dark:bg-[#0d1118] dark:text-white"
            >
              <option value="created_at">Saved date</option>
              <option value="updated_at">Last updated</option>
              <option value="location_name">Location name</option>
              <option value="start_date">Range start</option>
            </select>
          </div>

          <div className="flex items-end gap-2 lg:col-span-2">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="records-sort-order"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                Order
              </label>
              <select
                id="records-sort-order"
                value={sortOrder}
                onChange={(e) => {
                  setPage(1);
                  setSortOrder(e.target.value);
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-white/10 dark:bg-[#0d1118] dark:text-white"
              >
                <option value="desc">Newest / Z–A</option>
                <option value="asc">Oldest / A–Z</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                title="Reset filters and sort"
                className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/[0.08]"
              >
                <FilterX className="h-3.5 w-3.5 text-cyan-500" />
                <span className="hidden xl:inline">Clear</span>
              </button>
            )}
          </div>
        </div>

        {hasActiveFilters && exportScopeCount === 0 && total > 0 && (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Select specific rows to export only a subset; otherwise Export all records downloads the
            entire saved archive.
          </p>
        )}
      </section>

      {/* Error State */}
      {error && (
        <section className="wq-card border-rose-500/30 p-6 text-center">
          <p className="text-sm font-medium text-rose-600 dark:text-rose-300">{error}</p>
          <button
            type="button"
            onClick={() => setLocalReload((n) => n + 1)}
            className="mt-3 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
          >
            Retry Loading Records
          </button>
        </section>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <section className="wq-card space-y-3 p-5">
          {[1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-white/[0.04]"
            />
          ))}
        </section>
      )}

      {/* Empty States (Distinct First-Use vs Filtered Empty) */}
      {!loading && !error && records.length === 0 && (
        <section className="wq-card flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-500/20 bg-cyan-50 text-cyan-600 dark:bg-cyan-500/10 dark:text-cyan-300">
            {hasActiveFilters ? (
              <FilterX className="h-6 w-6" />
            ) : (
              <Database className="h-6 w-6" />
            )}
          </div>

          {hasActiveFilters ? (
            <>
              <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
                No matching records
              </h2>
              <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
                No saved entries match your current search or query mode filter.
              </p>
              <button
                type="button"
                onClick={handleClearFilters}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
              >
                <FilterX className="h-4 w-4" />
                Clear filters
              </button>
            </>
          ) : (
            <>
              <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
                No saved records yet
              </h2>
              <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
                Inspect current conditions on Overview or run an ERA5 archive query on Historical
                Weather, then save a snapshot with storage consent.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('overview')}
                  className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
                >
                  <Compass className="h-4 w-4" />
                  Explore Overview
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('historical')}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                >
                  <History className="h-4 w-4" />
                  Analyze historical weather
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {/* Populated Desktop Table */}
      {!loading && !error && records.length > 0 && (
        <>
          <section className="wq-card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-white/[0.08] dark:bg-white/[0.02] dark:text-slate-400">
                  <tr>
                    <th className="w-10 px-4 py-3.5">
                      <input
                        type="checkbox"
                        checked={allOnPageSelected}
                        onChange={toggleSelectAll}
                        aria-label="Select all records on this page"
                        className="h-4 w-4 rounded border-slate-300 text-cyan-500 focus:ring-cyan-500 dark:border-white/20 dark:bg-slate-900"
                      />
                    </th>
                    <th className="px-4 py-3.5">Location</th>
                    <th className="px-4 py-3.5">Mode & Scope</th>
                    <th className="px-4 py-3.5">Weather Summary</th>
                    <th className="px-4 py-3.5">Saved</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {records.map((record) => {
                    const summary = summarizeSnapshot(record, tempUnit);
                    const isSelected = selectedIds.includes(record.id);
                    return (
                      <tr
                        key={record.id}
                        className={`transition hover:bg-slate-50/80 dark:hover:bg-white/[0.03] ${
                          isSelected ? 'bg-cyan-50/60 dark:bg-cyan-500/[0.06]' : ''
                        }`}
                      >
                        <td className="px-4 py-3.5 align-top">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(record.id)}
                            aria-label={`Select record ${record.resolved_name || record.location_name}`}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-cyan-500 focus:ring-cyan-500 dark:border-white/20 dark:bg-slate-900"
                          />
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {record.resolved_name || record.location_name}
                            {record.country ? (
                              <span className="font-normal text-slate-500 dark:text-slate-400">
                                , {record.country}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                            <MapPin className="h-3 w-3 shrink-0" />
                            <span>
                              {record.latitude.toFixed(2)}°, {record.longitude.toFixed(2)}°
                            </span>
                            {record.notes && (
                              <span className="truncate max-w-[200px] text-slate-400 dark:text-slate-500">
                                · &ldquo;{record.notes}&rdquo;
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                              QUERY_TYPE_BADGES[record.query_type] || QUERY_TYPE_BADGES.current
                            }`}
                          >
                            {QUERY_TYPE_LABELS[record.query_type] || record.query_type}
                          </span>
                          <div className="mt-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                            <Calendar className="h-3 w-3 shrink-0" />
                            <span>
                              {record.start_date && record.end_date
                                ? `${formatShortDate(record.start_date)} → ${formatShortDate(record.end_date)}`
                                : 'Point observation'}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="font-medium text-slate-900 dark:text-white">
                            {summary.primary}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {summary.secondary}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top text-xs text-slate-500 dark:text-slate-400">
                          <div>{formatSavedTimestamp(record.created_at)}</div>
                          <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                            #{record.id}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right align-top">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(record)}
                              aria-label={`View record #${record.id}`}
                              title="View details"
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-cyan-600 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-cyan-300"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRecord(record)}
                              aria-label={`Edit record #${record.id}`}
                              title="Edit record"
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-amber-600 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-amber-300"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingRecord(record)}
                              aria-label={`Delete record #${record.id}`}
                              title="Delete record"
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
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
          </section>

          {/* Populated Mobile Card List */}
          <section className="space-y-3 md:hidden">
            {records.map((record) => {
              const summary = summarizeSnapshot(record, tempUnit);
              const isSelected = selectedIds.includes(record.id);
              return (
                <article
                  key={record.id}
                  className={`wq-card p-4 ${
                    isSelected ? 'ring-1 ring-cyan-500/50' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(record.id)}
                        aria-label={`Select record ${record.resolved_name || record.location_name}`}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-cyan-500 focus:ring-cyan-500 dark:border-white/20 dark:bg-slate-900"
                      />
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {record.resolved_name || record.location_name}
                          {record.country ? `, ${record.country}` : ''}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {formatSavedTimestamp(record.created_at)} · #{record.id}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        QUERY_TYPE_BADGES[record.query_type] || QUERY_TYPE_BADGES.current
                      }`}
                    >
                      {QUERY_TYPE_LABELS[record.query_type] || record.query_type}
                    </span>
                  </div>

                  <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-white/[0.03]">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {summary.primary}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {summary.secondary}
                    </p>
                    {record.start_date && record.end_date && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {formatShortDate(record.start_date)} → {formatShortDate(record.end_date)}
                      </p>
                    )}
                    {record.notes && (
                      <p className="mt-1.5 border-t border-slate-200/70 pt-1.5 text-xs text-slate-600 dark:border-white/[0.06] dark:text-slate-300">
                        {record.notes}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setViewingRecord(record)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingRecord(record)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingRecord(record)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </article>
              );
            })}
          </section>

          {/* Pagination (Hidden cleanly when total === 0) */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Page {page} of {totalPages} · {total} total record{total === 1 ? '' : 's'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      <RecordDetailModal
        record={viewingRecord}
        tempUnit={tempUnit}
        onClose={() => setViewingRecord(null)}
      />

      {editingRecord && (
        <EditRecordModal
          key={editingRecord.id}
          record={editingRecord}
          saving={savingEdit}
          onClose={() => setEditingRecord(null)}
          onSave={handleSaveEdit}
        />
      )}

      <DeleteRecordModal
        record={deletingRecord}
        deleting={deleting}
        onClose={() => setDeletingRecord(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
