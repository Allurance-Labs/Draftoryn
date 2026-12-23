// Client-safe configuration. ONLY public EXPO_PUBLIC_* configuration is exposed here.
// Privileged credentials (DATABASE_URL, NEON_REALTIME_SECRET, AI API keys) live exclusively
// on the server runtime and are NEVER imported into the client bundle.

const PRODUCTION_API_URL = "https://draftoryn-api.allurance.workers.dev";

function resolveApiBase(): string {
  const envBase = process.env.EXPO_PUBLIC_API_BASE;
  const browserWindow =
    typeof globalThis !== "undefined"
      ? (globalThis as unknown as { window?: { location?: { hostname?: string } } }).window
      : undefined;
  if (browserWindow && browserWindow.location && browserWindow.location.hostname) {
    const host = browserWindow.location.hostname;
    const isLocal = host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0";
    if (!isLocal) {
      if (!envBase || envBase.includes("localhost") || envBase.includes("127.0.0.1")) {
        return PRODUCTION_API_URL;
      }
      return envBase;
    }
  }
  return envBase || "http://localhost:8787";
}

export const API_BASE: string = resolveApiBase();

export function apiUrl(path: string): string {
  const base = resolveApiBase().replace(/\/$/, "");
  if (!base) return path;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}
