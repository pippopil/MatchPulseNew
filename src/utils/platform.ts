import { DataSourceType, MatchAnalysis } from '../types/football';

const MATCHES_CACHE_PREFIX = 'matchpulse_matches_cache_v1_';

export interface SimpleHttpResponse {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
  json: () => Promise<any>;
}

function getCapacitorGlobal(): any | null {
  if (typeof window === 'undefined') return null;
  return (window as any).Capacitor || null;
}

/**
 * Returns true when running inside a native Capacitor mobile container (Android/iOS APK).
 * Safe to call in Node.js, Vite dev, MatchPulse.bat, and mobile browsers.
 */
export function isNativeCapacitor(): boolean {
  try {
    const cap = getCapacitorGlobal();
    if (!cap) return false;
    if (typeof cap.isNativePlatform === 'function') {
      return Boolean(cap.isNativePlatform());
    }
    const platform = typeof cap.getPlatform === 'function' ? cap.getPlatform() : cap.platform;
    return platform === 'android' || platform === 'ios';
  } catch {
    return false;
  }
}

export function isNativeAndroid(): boolean {
  try {
    const cap = getCapacitorGlobal();
    if (!cap) return false;
    const platform = typeof cap.getPlatform === 'function' ? cap.getPlatform() : cap.platform;
    return platform === 'android' && isNativeCapacitor();
  } catch {
    return false;
  }
}

/**
 * Safe fetch with AbortController timeout compatible with older Android WebViews
 * (avoids AbortSignal.timeout which requires Chromium 103+).
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = 6000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function normalizeHeaders(headers?: HeadersInit): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headers) return result;
  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      result[key] = value;
    });
  } else if (Array.isArray(headers)) {
    for (const [key, value] of headers) {
      result[key] = value;
    }
  } else {
    for (const [key, value] of Object.entries(headers)) {
      if (value !== undefined) result[key] = String(value);
    }
  }
  return result;
}

function wrapNativeResponse(res: any): SimpleHttpResponse {
  const status = Number(res?.status ?? 0);
  const ok = status >= 200 && status < 300;
  const rawData = res?.data;
  const textValue =
    typeof rawData === 'string'
      ? rawData
      : rawData !== undefined && rawData !== null
      ? JSON.stringify(rawData)
      : '';

  return {
    ok,
    status,
    text: async () => textValue,
    json: async () => {
      if (rawData !== undefined && rawData !== null && typeof rawData !== 'string') {
        return rawData;
      }
      return JSON.parse(textValue || '{}');
    },
  };
}

/**
 * Executes an HTTP GET via Capacitor native HTTP plugin on Android/iOS,
 * bypassing WebView CORS restrictions without needing a proxy server.
 */
export async function nativeHttpGet(
  url: string,
  headers?: HeadersInit,
  timeoutMs: number = 6000
): Promise<SimpleHttpResponse | null> {
  try {
    const cap = getCapacitorGlobal();
    const httpPlugin = cap?.Plugins?.CapacitorHttp;
    if (!httpPlugin || typeof httpPlugin.get !== 'function') {
      return null;
    }

    const res = await httpPlugin.get({
      url,
      headers: normalizeHeaders(headers),
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      responseType: 'text',
    });

    return wrapNativeResponse(res);
  } catch {
    return null;
  }
}

/**
 * Executes an HTTP POST via Capacitor native HTTP plugin on Android/iOS.
 */
export async function nativeHttpPost(
  url: string,
  body: Record<string, any>,
  headers?: HeadersInit,
  timeoutMs: number = 8000
): Promise<SimpleHttpResponse | null> {
  try {
    const cap = getCapacitorGlobal();
    const httpPlugin = cap?.Plugins?.CapacitorHttp;
    if (!httpPlugin || typeof httpPlugin.post !== 'function') {
      return null;
    }

    const res = await httpPlugin.post({
      url,
      headers: {
        'Content-Type': 'application/json',
        ...normalizeHeaders(headers),
      },
      data: body,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      responseType: 'json',
    });

    return wrapNativeResponse(res);
  } catch {
    return null;
  }
}

/**
 * Persists latest valid matches locally for instant startup and offline resilience on mobile.
 */
export function saveCachedMatches(source: DataSourceType, matches: MatchAnalysis[]): void {
  if (typeof window === 'undefined' || !matches || matches.length === 0) return;
  try {
    const payload = {
      savedAt: Date.now(),
      matches: matches.slice(0, 250),
    };
    localStorage.setItem(`${MATCHES_CACHE_PREFIX}${source}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors on constrained devices
  }
}

export function loadCachedMatches(
  source: DataSourceType,
  maxAgeMs: number = 6 * 60 * 60 * 1000
): { matches: MatchAnalysis[]; savedAt: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${MATCHES_CACHE_PREFIX}${source}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.matches) || parsed.matches.length === 0) return null;
    const savedAt = Number(parsed.savedAt || 0);
    if (savedAt > 0 && Date.now() - savedAt > maxAgeMs) {
      return null;
    }
    return { matches: parsed.matches, savedAt };
  } catch {
    return null;
  }
}

/**
 * Syncs Android/iOS native status bar appearance with the app's light/dark theme.
 */
export async function syncNativeStatusBar(isDark: boolean): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    if (isNativeAndroid()) {
      await StatusBar.setBackgroundColor({ color: isDark ? '#0B0F17' : '#FFFFFF' });
      await StatusBar.setOverlaysWebView({ overlay: false });
    }
  } catch {
    // Plugin unavailable
  }
}

/**
 * Hides native splash screen cleanly after React finishes mounting.
 */
export async function hideNativeSplashScreen(): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide();
  } catch {
    // Plugin unavailable
  }
}
