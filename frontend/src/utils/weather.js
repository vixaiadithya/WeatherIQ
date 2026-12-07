/**
 * Shared weather unit conversions, WMO icon/theme mapping, and date validation helpers.
 */

export const HISTORICAL_MIN_DATE = '1940-01-01';
export const MAX_HISTORICAL_DAYS = 90;

export function convertTemp(celsius, unit = 'C') {
  if (celsius === null || celsius === undefined || Number.isNaN(Number(celsius))) {
    return null;
  }
  const value = Number(celsius);
  if (unit === 'F') {
    return (value * 9) / 5 + 32;
  }
  return value;
}

export function formatTemp(celsius, unit = 'C', decimals = 1) {
  const converted = convertTemp(celsius, unit);
  if (converted === null) return '—';
  return `${converted.toFixed(decimals)}°${unit}`;
}

export function formatCompassDirection(degrees) {
  if (degrees === null || degrees === undefined || Number.isNaN(Number(degrees))) {
    return '—';
  }
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index = Math.round((((Number(degrees) % 360) + 360) % 360) / 45) % 8;
  return `${directions[index]} (${Math.round(Number(degrees))}°)`;
}

export function formatShortDate(isoDate) {
  if (!isoDate) return '—';
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatHourLabel(isoDateTime) {
  if (!isoDateTime) return '';
  const timePart = isoDateTime.split('T')[1];
  return timePart ? timePart.slice(0, 5) : isoDateTime;
}

export function formatObservedTime(isoDateTime) {
  if (!isoDateTime) return '—';
  const [datePart, timePart] = isoDateTime.split('T');
  if (!timePart) return isoDateTime;
  return `${formatShortDate(datePart)} · ${timePart.slice(0, 5)}`;
}

export function getUtcTodayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function getDaysAgoIso(daysAgo) {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() - daysAgo);
  return dt.toISOString().slice(0, 10);
}

export function validateHistoricalDates(startDate, endDate) {
  if (!startDate || !endDate) {
    return 'Both start date and end date are required for historical queries.';
  }
  if (startDate > endDate) {
    return 'Start date cannot be after end date.';
  }
  if (startDate < HISTORICAL_MIN_DATE) {
    return `Historical reanalysis data is available from ${HISTORICAL_MIN_DATE} onward.`;
  }
  const todayIso = getUtcTodayIso();
  if (endDate > todayIso) {
    return 'Historical end date cannot be in the future.';
  }
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  const diffDays = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24));
  if (diffDays > MAX_HISTORICAL_DAYS) {
    return `Historical date range cannot exceed ${MAX_HISTORICAL_DAYS} days.`;
  }
  return null;
}

export function getWeatherPresentation(weatherCode, isDay = true) {
  const code = weatherCode === null || weatherCode === undefined ? -1 : Number(weatherCode);

  if (code === 0 || code === 1) {
    return {
      iconKey: isDay === false ? 'moon' : 'sun',
      heroGradient:
        isDay === false
          ? 'from-slate-900 via-indigo-950 to-slate-900 text-white'
          : 'from-sky-600 via-blue-600 to-indigo-700 text-white',
      accentBadge: isDay === false ? 'bg-indigo-400/20 text-indigo-100' : 'bg-white/20 text-white',
    };
  }
  if (code === 2 || code === 3) {
    return {
      iconKey: code === 2 ? 'partly-cloudy' : 'cloud',
      heroGradient:
        isDay === false
          ? 'from-slate-800 via-slate-900 to-indigo-950 text-white'
          : 'from-slate-700 via-sky-700 to-slate-800 text-white',
      accentBadge: 'bg-white/15 text-slate-100',
    };
  }
  if (code === 45 || code === 48) {
    return {
      iconKey: 'fog',
      heroGradient: 'from-slate-700 via-slate-600 to-slate-800 text-white',
      accentBadge: 'bg-white/15 text-slate-100',
    };
  }
  if (code >= 51 && code <= 57) {
    return {
      iconKey: 'drizzle',
      heroGradient: 'from-cyan-800 via-slate-800 to-blue-900 text-white',
      accentBadge: 'bg-cyan-300/20 text-cyan-100',
    };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return {
      iconKey: 'rain',
      heroGradient: 'from-blue-900 via-slate-800 to-indigo-950 text-white',
      accentBadge: 'bg-sky-300/20 text-sky-100',
    };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return {
      iconKey: 'snow',
      heroGradient: 'from-slate-700 via-sky-800 to-indigo-900 text-white',
      accentBadge: 'bg-sky-200/20 text-sky-50',
    };
  }
  if (code >= 95) {
    return {
      iconKey: 'thunder',
      heroGradient: 'from-slate-900 via-purple-950 to-indigo-950 text-white',
      accentBadge: 'bg-amber-400/20 text-amber-100',
    };
  }

  return {
    iconKey: 'partly-cloudy',
    heroGradient: 'from-slate-800 via-sky-900 to-slate-900 text-white',
    accentBadge: 'bg-white/15 text-slate-100',
  };
}
