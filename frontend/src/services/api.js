import axios from 'axios';

export function normalizeApiBaseUrl(rawUrl) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim().replace(/\/+$/, '') : '';
  if (!trimmed) return '/api/v1';

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.pathname === '/' || parsed.pathname === '') {
        return `${trimmed}/api/v1`;
      }
    } catch {
      return trimmed;
    }
  }

  return trimmed;
}

const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export class ApiRequestError extends Error {
  constructor(message, { status = null, code = null, isCanceled = false } = {}) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.isCanceled = isCanceled;
  }
}

export function isRequestCanceled(error) {
  return Boolean(error?.isCanceled || axios.isCancel(error) || error?.name === 'AbortError');
}

export function normalizeApiError(error) {
  if (axios.isCancel(error) || error?.code === 'ERR_CANCELED') {
    return new ApiRequestError('Request canceled.', { isCanceled: true, code: 'canceled' });
  }

  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? null;
    const data = error.response?.data;
    const code = typeof data?.code === 'string' ? data.code : null;

    if (Array.isArray(data?.errors) && data.errors.length > 0 && data.errors[0]?.msg) {
      const cleanMsg = String(data.errors[0].msg).replace(/^Value error,\s*/i, '');
      return new ApiRequestError(cleanMsg, { status, code });
    }

    if (typeof data?.detail === 'string' && data.detail.trim()) {
      return new ApiRequestError(data.detail, { status, code });
    }

    if (error.code === 'ECONNABORTED') {
      return new ApiRequestError('Request timed out while contacting the WeatherIQ backend.', {
        status,
        code: 'timeout',
      });
    }

    if (!error.response) {
      return new ApiRequestError(
        'Unable to reach the WeatherIQ backend server. Please verify the API service is running.',
        { code: 'network_error' }
      );
    }

    return new ApiRequestError(`Server error (${status}).`, { status, code });
  }

  if (error instanceof ApiRequestError) {
    return error;
  }

  return new ApiRequestError(
    error instanceof Error ? error.message : 'An unexpected error occurred.'
  );
}

apiClient.interceptors.response.use(
  (response) => response,
  (error) => Promise.reject(normalizeApiError(error))
);

export async function fetchHealthStatus({ signal } = {}) {
  const { data } = await apiClient.get('/health', { signal });
  return data;
}

export async function geocodeLocation(query, { signal } = {}) {
  const { data } = await apiClient.get('/weather/geocode', {
    params: { q: query },
    signal,
  });
  return data;
}

export async function fetchCurrentWeather(lat, lon, { signal } = {}) {
  const { data } = await apiClient.get('/weather/current', {
    params: { lat, lon },
    signal,
  });
  return data;
}

export async function fetchForecast(lat, lon, days = 5, { signal } = {}) {
  const { data } = await apiClient.get('/weather/forecast', {
    params: { lat, lon, days },
    signal,
  });
  return data;
}

export async function fetchHistoricalWeather(lat, lon, startDate, endDate, { signal } = {}) {
  const { data } = await apiClient.get('/weather/historical', {
    params: {
      lat,
      lon,
      start_date: startDate,
      end_date: endDate,
    },
    signal,
  });
  return data;
}

export async function createWeatherRecord(payload) {
  const { data } = await apiClient.post('/records', payload);
  return data;
}

export async function listWeatherRecords(params = {}, { signal } = {}) {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  );
  const { data } = await apiClient.get('/records', { params: cleanParams, signal });
  return data;
}

export async function getWeatherRecord(recordId, { signal } = {}) {
  const { data } = await apiClient.get(`/records/${recordId}`, { signal });
  return data;
}

export async function updateWeatherRecord(recordId, payload) {
  const { data } = await apiClient.patch(`/records/${recordId}`, payload);
  return data;
}

export async function deleteWeatherRecord(recordId) {
  const { data } = await apiClient.delete(`/records/${recordId}`);
  return data;
}

export async function downloadRecordsExport(format = 'csv', ids = null) {
  const params = { format };
  if (Array.isArray(ids) && ids.length > 0) {
    params.ids = ids.join(',');
  }

  try {
    const response = await axios.get(`${API_BASE_URL}/records/export`, {
      params,
      responseType: 'blob',
      timeout: 45000,
    });

    const disposition = response.headers['content-disposition'] || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match?.[1] || `weatheriq_records.${format}`;

    const blob = new Blob([response.data], {
      type: format === 'csv' ? 'text/csv;charset=utf-8;' : 'application/json;charset=utf-8;',
    });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(url);

    return filename;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
      const text = await error.response.data.text();
      try {
        const parsed = JSON.parse(text);
        throw new ApiRequestError(parsed.detail || 'Export failed.', {
          status: error.response.status,
          code: parsed.code || null,
        });
      } catch (parseErr) {
        if (parseErr instanceof ApiRequestError) throw parseErr;
      }
    }
    throw normalizeApiError(error);
  }
}
