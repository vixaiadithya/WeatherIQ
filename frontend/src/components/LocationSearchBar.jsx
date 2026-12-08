import { useEffect, useId, useRef, useState } from 'react';
import { LocateFixed, Loader2, MapPin, Search, X } from 'lucide-react';
import { geocodeLocation, isRequestCanceled } from '../services/api';

export default function LocationSearchBar({
  onSelectLocation,
  onUseCurrentLocation,
  locating = false,
  placeholder = 'Search city, postal code, or coordinates (e.g., Chennai or 13.08, 80.27)...',
  showGeolocation = true,
  initialQuery = '',
  inputRef = null,
}) {
  const inputId = useId();
  const listboxId = useId();
  const containerRef = useRef(null);
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const data = await geocodeLocation(trimmed, { signal: controller.signal });
        setResults(data.results || []);
        setActiveIndex(data.results?.length ? 0 : -1);
        setOpen(true);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        setResults([]);
        setActiveIndex(-1);
        setErrorMsg(err.message);
        setOpen(true);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function handleQueryChange(nextValue) {
    setQuery(nextValue);
    if (nextValue.trim().length < 2) {
      setResults([]);
      setErrorMsg(null);
      setLoading(false);
      setOpen(false);
    }
  }

  function handleSelect(item) {
    const labelParts = [item.name, item.admin1, item.country].filter(Boolean);
    const displayLabel = labelParts.join(', ');
    setQuery(displayLabel);
    setOpen(false);
    setErrorMsg(null);
    onSelectLocation({
      locationName: item.name,
      resolvedName: [item.name, item.admin1].filter(Boolean).join(', ') || item.name,
      country: item.country || null,
      latitude: item.latitude,
      longitude: item.longitude,
      timezone: item.timezone || null,
      isPreciseLocation: false,
    });
  }

  function handleKeyDown(event) {
    if (!open || results.length === 0) {
      if (event.key === 'Escape') setOpen(false);
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
    } else if (event.key === 'Enter' && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault();
      handleSelect(results[activeIndex]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative flex w-full flex-col gap-2 sm:flex-row sm:items-center">
      <div className="relative flex-1">
        <label htmlFor={inputId} className="sr-only">
          Search weather location
        </label>
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          onFocus={() => {
            if (results.length > 0 || errorMsg) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full rounded-2xl border border-slate-200/80 bg-white/95 py-3 pl-11 pr-10 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-white/[0.08] dark:bg-[#0d1526]/90 dark:text-slate-100 dark:placeholder:text-slate-500"
        />
        {loading && (
          <Loader2
            className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-sky-500"
            aria-label="Searching locations"
          />
        )}
        {!loading && query && (
          <button
            type="button"
            onClick={() => handleQueryChange('')}
            aria-label="Clear location search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        {open && (
          <div
            id={listboxId}
            role="listbox"
            className="absolute left-0 right-0 top-full z-40 mt-2 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            {errorMsg ? (
              <div className="px-3 py-2.5 text-sm text-slate-600 dark:text-slate-300">
                {errorMsg}
              </div>
            ) : results.length === 0 ? (
              <div className="px-3 py-2.5 text-sm text-slate-500 dark:text-slate-400">
                No matching locations found.
              </div>
            ) : (
              results.map((item, idx) => {
                const isSelected = idx === activeIndex;
                const regionText = [item.admin1, item.country].filter(Boolean).join(', ');
                return (
                  <button
                    key={`${item.id || item.name}-${item.latitude}-${item.longitude}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(item)}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${
                      isSelected
                        ? 'bg-sky-50 text-sky-900 dark:bg-sky-500/15 dark:text-sky-100'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <MapPin className="h-4 w-4 shrink-0 text-sky-500" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{item.name}</p>
                        {regionText && (
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {regionText}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-slate-400">
                      {item.latitude.toFixed(2)}, {item.longitude.toFixed(2)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {showGeolocation && onUseCurrentLocation && (
        <button
          type="button"
          onClick={onUseCurrentLocation}
          disabled={locating}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white/95 px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:border-sky-500/40 hover:bg-slate-50 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 dark:border-white/[0.08] dark:bg-[#0d1526]/90 dark:text-slate-200 dark:hover:border-cyan-400/30 dark:hover:bg-[#131e36]"
        >
          {locating ? (
            <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
          ) : (
            <LocateFixed className="h-4 w-4 text-sky-500" />
          )}
          <span>{locating ? 'Locating...' : 'Use My Location'}</span>
        </button>
      )}
    </div>
  );
}
