import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const VARIANTS = {
  success: {
    container:
      'border-emerald-500/30 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/90 dark:text-emerald-100',
    icon: CheckCircle2,
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    role: 'status',
  },
  error: {
    container:
      'border-rose-500/30 bg-rose-50 text-rose-900 dark:bg-rose-950/90 dark:text-rose-100',
    icon: AlertCircle,
    iconColor: 'text-rose-600 dark:text-rose-400',
    role: 'alert',
  },
  info: {
    container:
      'border-sky-500/30 bg-sky-50 text-sky-900 dark:bg-sky-950/90 dark:text-sky-100',
    icon: Info,
    iconColor: 'text-sky-600 dark:text-sky-400',
    role: 'status',
  },
};

export default function ToastBanner({ toast, onDismiss }) {
  if (!toast) return null;

  const variant = VARIANTS[toast.type] || VARIANTS.info;
  const Icon = variant.icon;

  return (
    <div
      role={variant.role}
      className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 rounded-xl border px-4 py-3 shadow-lg backdrop-blur-md transition-all ${variant.container}`}
    >
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${variant.iconColor}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        {toast.title && <p className="font-semibold">{toast.title}</p>}
        <p className="opacity-90">{toast.message}</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="rounded-lg p-1 opacity-70 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
