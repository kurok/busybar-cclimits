export type UsageWindow = { used: number; resetsAt: number | null };
export type Usage = { fiveHour: UsageWindow | null; sevenDay: UsageWindow | null };
export type Configuration =
  | { mode: "demo" | "setup" }
  | { mode: "live"; endpoint: string; token: string };

function isLocalEndpoint(endpoint: string): boolean {
  const match = /^http:\/\/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::([1-9]\d{0,4}))?\/v1\/limits$/.exec(endpoint);
  if (!match) return false;
  const octets = match.slice(1, 5).map(Number);
  if (octets.some((octet, index) => octet > 255 || String(octet) !== match[index + 1])) return false;
  if (match[5] && Number(match[5]) > 65535) return false;
  const [first, second] = octets;
  return first === 10 || first === 127 || (first === 192 && second === 168)
    || (first === 172 && second >= 16 && second <= 31);
}

export function configFromSettings(values: Record<string, unknown>): Configuration {
  const endpoint = typeof values.endpoint === "string" ? values.endpoint.trim() : "";
  const token = typeof values.companion_token === "string" ? values.companion_token.trim() : "";
  if (!endpoint && !token) return { mode: "demo" };
  if (!isLocalEndpoint(endpoint) || !/^[A-Za-z0-9_-]{43}$/.test(token)) return { mode: "setup" };
  return { mode: "live", endpoint, token };
}

function decodeWindow(value: unknown): UsageWindow | null | undefined {
  if (value === null) return null;
  if (!value || typeof value !== "object") return undefined;
  const { used_percentage: used, resets_at: resetsAt } = value as Record<string, unknown>;
  if (typeof used !== "number" || !Number.isFinite(used) || used < 0 || used > 100) return undefined;
  if (resetsAt !== null && (typeof resetsAt !== "number" || !Number.isSafeInteger(resetsAt))) return undefined;
  return { used, resetsAt };
}

export function decodeUsage(payload: unknown): Usage | null {
  if (!payload || typeof payload !== "object") return null;
  const raw = payload as Record<string, unknown>;
  if (raw.version !== 1) return null;
  const fiveHour = decodeWindow(raw.five_hour);
  const sevenDay = decodeWindow(raw.seven_day);
  return fiveHour === undefined || sevenDay === undefined ? null : { fiveHour, sevenDay };
}

function countdown(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes}M`;
  const hours = Math.floor(minutes / 60);
  if (hours < 10) return `${hours}H${String(minutes % 60).padStart(2, "0")}`;
  if (hours < 24) return `${hours}H`;
  return `${Math.min(99, Math.floor(hours / 24))}D`;
}

export function rowValues(window: UsageWindow | null, now: number) {
  if (!window) return { used: 0, percent: "--", reset: "--" };
  const left = window.resetsAt === null ? null : window.resetsAt - now;
  const used = left !== null && left <= 0 ? 0 : window.used;
  return {
    used,
    percent: `${Math.round(used)}%`,
    reset: left !== null && left > 0 ? countdown(left) : "--",
  };
}

export function demoUsage(now: number): Usage {
  return {
    fiveHour: { used: 82, resetsAt: now + 4620 },
    sevenDay: { used: 34, resetsAt: now + 183600 },
  };
}
