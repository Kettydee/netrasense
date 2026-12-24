import { CAMERA_STREAM_URL_KEY } from "@/components/CameraFeed";
import type { ThreatLevel } from "@/lib/netrasense";

export const SENSOR_SERVER_URL_KEY = "netrasense:sensorServerUrl";
export const SENSOR_SERVER_TOKEN_KEY = "netrasense:sensorServerToken";

/**
 * The Python server requires a token once it listens on the network rather
 * than on this machine alone. Requests from the same machine never need one,
 * so this is empty for a normal local setup.
 */
export function getServerToken(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(SENSOR_SERVER_TOKEN_KEY)?.trim() ?? "";
}

export function serverAuthHeaders(): Record<string, string> {
  const token = getServerToken();
  return token ? { "X-NetraSense-Token": token } : {};
}

/** For URLs the browser loads itself, such as an img src, which cannot carry headers. */
export function withServerToken(url: string): string {
  const token = getServerToken();
  if (!token) return url;
  return `${url}${url.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`;
}

// ── Heartbeat timeout must match the Python backend constant ──────────
export const SENSOR_HEARTBEAT_TIMEOUT_S = 3;

export type HardwareThreatLevel = "NORMAL" | "WARNING" | "ALARM" | "CRITICAL";

export type SensorReading = {
  distance_cm: number;
  timestamp: string;
  device_id: string;
  threat_level: HardwareThreatLevel;
  processing_latency_ms?: number;
};

export type SensorStatus = {
  connected: boolean;
  port: string | null;
  last_error: string | null;
};

// ── New authoritative hardware status types ────────────────────────────

export type ArduinoStatus = {
  connected: boolean;
  port: string | null;
  last_error: string | null;
  status: "CONNECTED" | "DISCONNECTED" | "ERROR";
  last_update: number;
  total_readings: number;
};

export type ObstacleWarningState =
  | "OBSTACLE_WARNING"
  | "CLEAR"
  | "SENSOR_ERROR"
  | "SENSOR_UNAVAILABLE";

export type ObstacleWarningInfo = {
  state: ObstacleWarningState;
  distance_cm: number | null;
  is_warning: boolean;
  is_clear: boolean;
  is_error: boolean;
  is_unavailable: boolean;
  alert_triggered: boolean;
  threat_level: string;
  timestamp: number;
  raw_reading_timestamp: string | null;
  age_seconds: number | null;
  error_message: string | null;
};

export type UltrasonicStatus = {
  active: boolean;
  distance_cm: number | null;
  threat_level: HardwareThreatLevel | null;
  device_id: string | null;
  timestamp: string | null;
  status: "ACTIVE" | "NOT ACTIVE";
  obstacle_state?: ObstacleWarningState;
  is_warning?: boolean;
  is_clear?: boolean;
  is_error?: boolean;
  is_unavailable?: boolean;
  age_seconds?: number | null;
  invalid_telemetry?: { timestamp: string; error: string; raw_line?: string } | null;
};

export type CameraHwStatus = {
  connected: boolean;
  fps: number;
  source: string | null;
  last_frame_timestamp: number | null;
  last_error: string | null;
  status: "ACTIVE" | "DISCONNECTED" | "ERROR";
};

export type AiStatus = {
  loaded: boolean;
  processing: boolean;
  model: string | null;
  status: "NOT READY" | "READY" | "READY (no camera)" | "PROCESSING";
};

export type SystemStatus = {
  status: "ONLINE" | "NO HARDWARE";
  sensor_heartbeat_timeout_s: number;
};

export type HardwareStatus = {
  system: SystemStatus;
  arduino: ArduinoStatus;
  ultrasonic: UltrasonicStatus;
  camera: CameraHwStatus;
  ai: AiStatus;
  obstacle_warning?: ObstacleWarningInfo;
};

export type SignalBreakdown = {
  distance_cm: number | null;
  threat_level: HardwareThreatLevel | null;
};

export type EnsembleBreakdown = {
  fused_distance_cm: number | null;
  fused_threat_level: HardwareThreatLevel | "NO DATA";
  confidence: number;
  signal_count: number;
  sensing_state?: "FUSED" | "SENSOR DEGRADED" | "NO VALID DATA";
  ultrasonic: SignalBreakdown;
  yolo: SignalBreakdown;
  depth: SignalBreakdown;
};

type SensorApiResponse = {
  sensor_data: SensorReading | null;
  sensor_status: SensorStatus;
  hardware_status?: HardwareStatus;
  obstacle_warning?: ObstacleWarningInfo;
  ensemble?: EnsembleBreakdown;
};

const DEFAULT_SENSOR_SERVER_URL = "http://localhost:5000";

/** Map the hardware's Phase 2 names onto the dashboard's existing visual tokens. */
export function hardwareThreatToUiLevel(level: HardwareThreatLevel): ThreatLevel {
  const map: Record<HardwareThreatLevel, ThreatLevel> = {
    NORMAL: "Normal",
    WARNING: "Warning",
    ALARM: "Alarming",
    CRITICAL: "Collision",
  };
  return map[level] ?? "Normal";
}

export function resolveSensorServerUrl(): string {
  if (typeof window === "undefined") return DEFAULT_SENSOR_SERVER_URL;

  const configured = window.localStorage.getItem(SENSOR_SERVER_URL_KEY)?.trim();
  if (configured) return configured.replace(/\/$/, "");

  // Reuse the configured YOLO server when its stream URL points to the same Python service.
  const cameraUrl = window.localStorage.getItem(CAMERA_STREAM_URL_KEY)?.trim();
  if (cameraUrl) {
    try {
      const { origin } = new URL(cameraUrl);
      return origin;
    } catch {
      // A malformed camera URL should not stop sensor fallback discovery.
    }
  }

  return DEFAULT_SENSOR_SERVER_URL;
}

export async function fetchSensorTelemetry(): Promise<SensorApiResponse> {
  const response = await fetch(`${resolveSensorServerUrl()}/api/latest`, {
    cache: "no-store",
    headers: { Accept: "application/json", ...serverAuthHeaders() },
  });
  if (!response.ok) throw new Error("Sensor service is unavailable");
  return (await response.json()) as SensorApiResponse;
}

// ── Unified /api/status types ──────────────────────────────────────
export type UnifiedStatusResponse = {
  hardware: HardwareStatus;
  sensor_data: SensorReading | null;
  ensemble: EnsembleBreakdown | null;
  fps: number;
  mode: string;
  detections: Array<Record<string, unknown>>;
};

/**
 * Fetch unified hardware + sensor + ensemble status in a single request.
 * Replaces the need to poll both /api/hardware-status and /api/latest.
 */
export async function fetchUnifiedStatus(): Promise<UnifiedStatusResponse> {
  const url = `${resolveSensorServerUrl()}/api/status`;
  const response = await fetch(url, {
    cache: "no-store",
    headers: { Accept: "application/json", ...serverAuthHeaders() },
  });
  if (!response.ok) throw new Error("Sensor service is unavailable");
  return (await response.json()) as UnifiedStatusResponse;
}

/**
 * Fetch ONLY the hardware status object.  Useful for lightweight polls
 * that don't need the full detection payload.
 */
export async function fetchHardwareStatus(): Promise<HardwareStatus> {
  // Prefer the dedicated endpoint if available; fall back to /api/latest.
  try {
    const res = await fetch(`${resolveSensorServerUrl()}/api/hardware-status`, {
      cache: "no-store",
      headers: { Accept: "application/json", ...serverAuthHeaders() },
    });
    if (res.ok) return (await res.json()) as HardwareStatus;
  } catch {
    // Fall through to /api/latest
  }

  const res = await fetch(`${resolveSensorServerUrl()}/api/latest`, {
    cache: "no-store",
    headers: { Accept: "application/json", ...serverAuthHeaders() },
  });
  if (!res.ok) throw new Error("Sensor service is unavailable");
  const data = (await res.json()) as SensorApiResponse;
  if (data.hardware_status) return data.hardware_status;

  // Very old server — fabricate a minimal status from the flat fields.
  return {
    system: { status: "NO HARDWARE", sensor_heartbeat_timeout_s: SENSOR_HEARTBEAT_TIMEOUT_S },
    arduino: {
      connected: data.sensor_status.connected,
      port: data.sensor_status.port,
      last_error: data.sensor_status.last_error,
      status: data.sensor_status.connected ? "CONNECTED" : "DISCONNECTED",
      last_update: 0,
      total_readings: 0,
    },
    ultrasonic: {
      active: !!data.sensor_data,
      distance_cm: data.sensor_data?.distance_cm ?? null,
      threat_level: data.sensor_data?.threat_level ?? null,
      device_id: data.sensor_data?.device_id ?? null,
      timestamp: data.sensor_data?.timestamp ?? null,
      status: data.sensor_data ? "ACTIVE" : "NOT ACTIVE",
    },
    camera: {
      connected: false,
      fps: 0,
      source: null,
      last_frame_timestamp: null,
      last_error: null,
      status: "DISCONNECTED",
    },
    ai: { loaded: false, processing: false, model: null, status: "NOT READY" },
  };
}
