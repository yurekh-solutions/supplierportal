/**
 * Shared API URL detection utility for all RitzYard frontends
 * Intelligently detects environment and returns appropriate API URL
 */

export const getApiUrl = (): string => {
  if (typeof window === 'undefined') {
    // Server-side rendering fallback
    return import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  }

  const hostname = window.location.hostname;
  console.log('🌐 Current hostname:', hostname);

  // Development: localhost
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    console.log('💻 Development mode: Using localhost backend');
    return 'http://localhost:5000/api';
  }

  // Production: Vercel deployments
  if (hostname.includes('vercel.app') || hostname === 'ritzyard.com' || hostname === 'www.ritzyard.com') {
    console.log('✅ Production mode: Using Render backend');
    return 'https://backendmatrix-ritzyard.onrender.com/api';
  }

  // Fallback to environment variable
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL;
  }
  
  // Last resort: localhost
  return 'http://localhost:5000/api';
};

export const API_BASE_URL = getApiUrl();

// Captured before any global patch so the readiness probe can never re-enter it.
const rawFetch: typeof fetch =
  typeof window !== 'undefined' ? window.fetch.bind(window) : (input, init) => fetch(input, init);

const isLoopbackHost = (hostname: string): boolean =>
  hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';

const hostOf = (url: string): string => {
  try {
    return new URL(url, typeof window !== 'undefined' ? window.location.href : 'http://localhost').hostname;
  } catch {
    return '';
  }
};

/**
 * Wake up the Render free tier server before making API calls.
 * Render sleeps after 15 min of inactivity; cold start takes 30-60s.
 */
export const wakeUpServer = async (): Promise<boolean> => {
  try {
    console.log('⏳ Waking up backend server...');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    await rawFetch(`${API_BASE_URL}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timeout);
    console.log('✅ Server is awake');
    return true;
  } catch {
    console.log('⚠️ Wake-up ping failed, server may still be booting...');
    return false;
  }
};

/**
 * Bounded readiness probe for Render cold starts and gateway outages.
 * Repeated probes are safe; caller decides what to retry after this resolves.
 */
export const waitForApiReady = async (
  apiUrl: string = API_BASE_URL,
  timeoutMs: number = 60000
): Promise<boolean> => {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return false;
    try {
      const response = await rawFetch(`${apiUrl}/health`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(Math.min(10000, remaining)),
      });
      if (response.ok) {
        const health = await response.json().catch(() => null);
        // Older servers report liveness only; accept them during rollout.
        if (health?.success === true && health.ready !== false) return true;
      }
    } catch {
      // Only the readiness probe is safe to repeat on a network failure.
    }
    await new Promise(resolve => setTimeout(resolve, Math.max(0, Math.min(2000, deadline - Date.now()))));
  }
};

/**
 * One shared readiness wait per backend base URL.
 * Pages fire several requests at once on mount; without this each of them
 * would start its own probe loop against the sleeping Render instance.
 * A confirmed-ready result is reused briefly so normal interactions stay fast.
 */
const readyGates = new Map<string, { pending: Promise<boolean> | null; readyUntil: number }>();

export const ensureApiReady = (apiUrl: string = API_BASE_URL): Promise<boolean> => {
  // A locally running backend never sleeps; waiting would only stall development.
  if (isLoopbackHost(hostOf(apiUrl))) return Promise.resolve(true);
  const gate = readyGates.get(apiUrl) || { pending: null, readyUntil: 0 };
  readyGates.set(apiUrl, gate);
  if (Date.now() < gate.readyUntil) return Promise.resolve(true);
  if (!gate.pending) {
    gate.pending = waitForApiReady(apiUrl).then((ready) => {
      gate.pending = null;
      if (ready) gate.readyUntil = Date.now() + 20000;
      return ready;
    });
  }
  return gate.pending;
};

const forgetApiReady = (apiUrl: string): void => {
  const gate = readyGates.get(apiUrl);
  if (gate) gate.readyUntil = 0;
};

const API_SEGMENT = '/api/';

// Requests are only held when they target the exact backend this app is
// configured for. CDNs, uploads and third-party /api/ paths pass through.
const API_ORIGIN = (() => {
  try {
    return new URL(API_BASE_URL, typeof window !== 'undefined' ? window.location.href : 'http://localhost').origin;
  } catch {
    return '';
  }
})();

// The gate may delay a request but must never hang it, so the wait is capped
// far below the browser timeout and the request goes out once the cap is hit.
const MAX_GATE_WAIT_MS = 20000;

const originOf = (url: string): string => {
  try {
    return new URL(url, typeof window !== 'undefined' ? window.location.href : 'http://localhost').origin;
  } catch {
    return '';
  }
};

const apiBaseFromUrl = (url: string): string | null => {
  const index = url.indexOf(API_SEGMENT);
  if (!API_ORIGIN || index === -1) return null;
  if (originOf(url) !== API_ORIGIN) return null;
  return `${API_ORIGIN}${url.slice(index, index + API_SEGMENT.length - 1)}`;
};

/**
 * Readiness wait with a hard ceiling. Resolving false on timeout is deliberate:
 * the caller still issues the request, so a stalled probe costs a delay and
 * never turns into a blocked or failed call.
 */
const waitBounded = (apiUrl: string): Promise<boolean> => {
  let timer: ReturnType<typeof setTimeout> = undefined;
  const cap = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), MAX_GATE_WAIT_MS);
  });
  return Promise.race([ensureApiReady(apiUrl).catch(() => false), cap]).finally(() => {
    if (timer) clearTimeout(timer);
  });
};

/**
 * Queue backend calls on the configured API origin behind one shared wake-up
 * probe. Render's edge answers a sleeping instance without CORS headers, so a
 * request fired during cold start surfaces in the console as a CORS /
 * "Failed to fetch" error even though the API itself is configured correctly.
 * The gate is fail-open: it only ever adds a bounded delay, arguments and
 * callers stay untouched.
 */
export const installApiReadinessGate = (): void => {
  if (typeof window === 'undefined' || (window as any).__ritzyardApiReadyGate) return;
  (window as any).__ritzyardApiReadyGate = true;
  const nativeFetch = rawFetch;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let base: string | null = null;
    try {
      const url =
        typeof input === 'string' ? input
          : input instanceof URL ? input.href
            : (input as Request).url;
      base = apiBaseFromUrl(url);
    } catch {
      base = null;
    }
    if (!base) return nativeFetch(input as RequestInfo, init);
    await waitBounded(base);
    try {
      return await nativeFetch(input as RequestInfo, init);
    } catch (error) {
      try {
        // The cached readiness can go stale if the instance sleeps mid-session.
        // Read-only requests are safe to run once more after a fresh wake-up.
        const method = (init?.method || (input as Request).method || 'GET').toUpperCase();
        const aborted = error instanceof DOMException && error.name === 'AbortError';
        if (aborted || method !== 'GET' || init?.body) throw error;
        forgetApiReady(base);
        await waitBounded(base);
        return await nativeFetch(input as RequestInfo, init);
      } catch {
        throw error;
      }
    }
  };
};

/**
 * Fetch wrapper with timeout support for Render cold starts.
 */
export const fetchWithTimeout = async (
  url: string,
  options: RequestInit,
  timeoutMs: number = 90000
): Promise<Response> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timeout);
    return response;
  } catch (err) {
    clearTimeout(timeout);
    throw err;
  }
};
