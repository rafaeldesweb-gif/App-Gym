export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(init?.body && typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => undefined);
  if (!response.ok) {
    const message = data?.message ?? data?.error?.message ?? (typeof data?.error === 'string' ? data.error : undefined);
    throw new ApiError(message ?? 'No se ha podido completar la solicitud. Inténtalo otra vez.', response.status);
  }
  return data as T;
}

export function write<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  return api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

export function formatMoney(amount: number, currency = 'EUR') {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency }).format(amount / 100);
}

export function formatDate(value: string, timeZone = 'Europe/Madrid', withTime = false) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' } : {}),
    timeZone,
  }).format(date);
}

export function messageOf(error: unknown) {
  if (error instanceof TypeError) return 'No se ha podido conectar. Comprueba tu conexión e inténtalo otra vez.';
  return error instanceof Error ? error.message : 'Ha ocurrido un error. Inténtalo otra vez.';
}
