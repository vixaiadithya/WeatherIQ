import { useEffect, useRef, useState } from 'react';
import { Loader2, ShieldCheck, X } from 'lucide-react';

export default function SaveRecordModal({
  open,
  returnFocusRef = null,
  ...props
}) {
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (open && props.location) {
      if (!previousFocusRef.current && document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
      return undefined;
    }

    const target = returnFocusRef?.current || previousFocusRef.current;
    previousFocusRef.current = null;
    if (target && typeof target.focus === 'function') {
      const frame = window.requestAnimationFrame(() => {
        target.focus();
      });
      return () => window.cancelAnimationFrame(frame);
    }
    return undefined;
  }, [open, props.location, returnFocusRef]);

  if (!open || !props.location) return null;

  return <SaveRecordDialogContent {...props} />;
}

function SaveRecordDialogContent({
  title = 'Save Weather Record',
  location,
  queryType,
  startDate = null,
  endDate = null,
  submitting = false,
  onClose,
  onConfirm,
}) {
  const [notes, setNotes] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const cancelButtonRef = useRef(null);

  useEffect(() => {
    const notesField = cancelButtonRef.current?.closest('form')?.querySelector('textarea');
    if (notesField instanceof HTMLElement) {
      notesField.focus();
    } else if (cancelButtonRef.current instanceof HTMLElement) {
      cancelButtonRef.current.focus();
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault();
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submitting]);

  const requiresConsent = Boolean(location.isPreciseLocation);
  const canSubmit = !submitting && (!requiresConsent || consentChecked);

  function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    onConfirm({
      notes: notes.trim() || null,
      locationConsent: requiresConsent ? consentChecked : false,
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-record-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
          <h2 id="save-record-title" className="text-lg font-semibold text-slate-900 dark:text-white">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-950/60">
            <p className="font-medium text-slate-900 dark:text-slate-100">
              {location.resolvedName || location.locationName}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Mode: <span className="font-medium capitalize">{queryType}</span> · Coordinates:{' '}
              {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}
            </p>
            {startDate && endDate && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Range: {startDate} to {endDate}
              </p>
            )}
          </div>

          {requiresConsent && (
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-50 p-3.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-amber-400 text-sky-600 focus:ring-sky-500"
              />
              <span>
                <span className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  Explicit Location Persistence Consent Required
                </span>
                <span className="mt-1 block opacity-90">
                  I consent to storing my precise device coordinates ({location.latitude.toFixed(4)},{' '}
                  {location.longitude.toFixed(4)}) in the WeatherIQ SQLite database.
                </span>
              </span>
            </label>
          )}

          <div>
            <label
              htmlFor="save-record-notes"
              className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Notes (Optional)
            </label>
            <textarea
              id="save-record-notes"
              rows={3}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add trip context, observation notes, or labels..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              ref={cancelButtonRef}
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Save to Database
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
