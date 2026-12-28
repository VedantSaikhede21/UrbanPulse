import { supabase } from './supabase';
import { expireDeadSession } from './auth';

/**
 * API base URL resolution.
 *
 * This app always talks to its own origin: the Vite dev server proxies `/api`
 * to the backend in development, and nginx does the same in the container and
 * in production. So the correct value of VITE_API_URL is the empty string.
 *
 * A localhost value is still tolerated for local dev (where the page itself is
 * served from localhost), but it is deliberately ignored when the page is
 * served from anywhere else. Without that guard a single stale
 * `VITE_API_URL=http://localhost:8000` baked into a build makes every API call
 * point at the *visitor's* own machine — which fails silently behind the
 * same-origin Content-Security-Policy and looks like "the whole app is broken".
 */
function resolveApiBase(): string {
  const configured = ((import.meta as any).env.VITE_API_URL ?? '').trim();
  if (!configured) return '';

  const isLoopback = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(configured);
  if (!isLoopback) return configured.replace(/\/$/, '');

  const pageHost = typeof window === 'undefined' ? '' : window.location.hostname;
  const pageIsLoopback = pageHost === 'localhost' || pageHost === '127.0.0.1' || pageHost === '::1';
  return pageIsLoopback ? configured.replace(/\/$/, '') : '';
}

const API_URL = resolveApiBase();

async function getAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export function apiUrl(path: string): string {
  return `${API_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

/**
 * The last answer for each address, kept while this tab is open. A page shows
 * it at once and replaces it when the fresh one arrives.
 */
const lastAnswers = new Map<string, unknown>();
let answersEpoch = 0;

export function lastAnswer<T>(path: string): T | undefined {
  return lastAnswers.get(path) as T | undefined;
}

/** After a change, or for another person, old answers are wrong. */
export function forgetAnswers(): void {
  answersEpoch += 1;
  lastAnswers.clear();
}

export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const token = await getAccessToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const reading = !options.method || options.method === 'GET';
  if (!reading) forgetAnswers();
  const epoch = answersEpoch;
  try {
    const res = await fetch(apiUrl(path), { ...options, headers, signal: controller.signal });
    if (!reading) forgetAnswers();
    else if (res.ok) {
      res.clone().json().then(body => { if (epoch === answersEpoch) lastAnswers.set(path, body); }, () => {});
    }
    if (res.status === 401 && token) await expireDeadSession();
    return res;
  } finally {
    clearTimeout(timeout);
  }
}

export async function apiUpload(path: string, file: File): Promise<Response> {
  const formData = new FormData();
  formData.append('file', file);
  const token = await getAccessToken();
  const headers = new Headers();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(apiUrl(path), { method: 'POST', body: formData, headers, signal: controller.signal });
    if (res.status === 401 && token) await expireDeadSession();
    return res;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Read a server-sent event stream with the caller's session attached.
 *
 * Use this instead of EventSource, which cannot send an Authorization header.
 * Resolves when the server ends the stream; rejects on an HTTP or network
 * error. Abort through `signal` when the component unmounts.
 */
export async function apiStream(
  path: string,
  onMessage: (data: string) => void,
  options: { signal?: AbortSignal; onOpen?: () => void } = {},
): Promise<void> {
  const headers = new Headers({ Accept: 'text/event-stream' });
  const token = await getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(apiUrl(path), { headers, signal: options.signal });
  if (res.status === 401 && token) await expireDeadSession();
  if (!res.ok || !res.body) throw new Error(`Stream failed (${res.status})`);
  options.onOpen?.();

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let end = buffer.indexOf('\n\n');
    while (end !== -1) {
      const data = buffer
        .slice(0, end)
        .split('\n')
        .filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).trimStart())
        .join('\n');
      buffer = buffer.slice(end + 2);
      if (data) onMessage(data);
      end = buffer.indexOf('\n\n');
    }
  }
}
