/**
 * Pemanggilan API dashboard dan pencatatan kejadian.
 */

import { API_URL, SAMPLE_RATE } from "./config";

export type ApiErrorKind = "network" | "timeout" | "http";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly kind: ApiErrorKind,
    public readonly status?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface PredictResponse {
  noise_probability: number;
  label: string;
  processing_ms: number;
  rms_dbfs?: number;
}

export interface HealthResponse {
  status: string;
  model_loaded: boolean;
  model_version?: string | null;
  feature_count?: number;
  decision_threshold?: number;
  sklearn_version: string;
  sample_rate?: number;
  classes?: number[];
}

export interface GlobalSettings {
  threshold1: number;
  threshold2: number;
  calmHoldSeconds: number;
  confirmDelaySeconds: number;
  alarmRepeatSeconds: number;
  micGain: number;
  updated_at: string | null;
}

export interface CreateEventInput {
  ambang_1: number;
  ambang_2: number;
  mic_gain: number;
}

export interface CreateEventResponse {
  id: number;
  update_token: string;
  status_kejadian: "Berlangsung";
  jam_mulai: string;
}

export interface UpdateEventInput {
  level_tertinggi: "Menunggu" | "Peringatan 1" | "Peringatan 2";
  skor_puncak: number;
  skor_rata_rata: number;
  durasi_ramai_detik: number;
  durasi_sangat_ramai_detik: number;
  alarm_1: number;
  alarm_2: number;
  peak_offset_s: number;
  first_alarm_offset_s: number | null;
  rms_dbfs_rata_rata: number | null;
  rms_dbfs_maksimum: number | null;
  finished: boolean;
}

async function readError(response: Response): Promise<string> {
  const detail = await response.text().catch(() => "");
  return detail || `Permintaan gagal (${response.status}).`;
}

/** Mengirim potongan audio PCM Float32 little-endian ke backend. */
export async function predict(
  audioBuffer: ArrayBuffer
): Promise<PredictResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(`${API_URL}/predict`, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Audio-Format": "float32le",
        "X-Sample-Rate": String(SAMPLE_RATE),
      },
      body: audioBuffer,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new ApiError(
        await readError(response),
        "http",
        response.status
      );
    }

    return response.json() as Promise<PredictResponse>;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(
        "Server klasifikasi tidak merespons dalam batas waktu.",
        "timeout"
      );
    }
    throw new ApiError(
      `Backend tidak dapat dijangkau di ${API_URL}. Pastikan server FastAPI sudah berjalan.`,
      "network"
    );
  } finally {
    clearTimeout(timeout);
  }
}

/** Mengambil pengaturan global yang berlaku untuk seluruh pengunjung. */
export async function getSettings(signal?: AbortSignal): Promise<GlobalSettings> {
  const response = await fetch(`${API_URL}/settings`, {
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new ApiError(await readError(response), "http", response.status);
  }
  return response.json() as Promise<GlobalSettings>;
}

/** Membuat catatan kejadian dan menerima token khusus untuk pembaruannya. */
export async function createEvent(
  input: CreateEventInput
): Promise<CreateEventResponse> {
  const response = await fetch(`${API_URL}/events`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new ApiError(await readError(response), "http", response.status);
  }
  return response.json() as Promise<CreateEventResponse>;
}

/** Memperbarui catatan kejadian memakai token yang diterima saat dibuat. */
export async function updateEvent(
  id: number,
  token: string,
  input: UpdateEventInput
): Promise<void> {
  const response = await fetch(`${API_URL}/events/${id}`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-Event-Token": token,
    },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new ApiError(await readError(response), "http", response.status);
  }
}

/** Memeriksa kesehatan dan kesiapan backend. */
export async function healthCheck(): Promise<HealthResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(`${API_URL}/health`, {
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new ApiError(
        `Pemeriksaan koneksi gagal (${response.status}).`,
        "http",
        response.status
      );
    }
    return response.json() as Promise<HealthResponse>;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(
        "Pemeriksaan koneksi melewati batas waktu.",
        "timeout"
      );
    }
    throw new ApiError(
      `Backend tidak dapat dijangkau di ${API_URL}. Pastikan server FastAPI sudah berjalan.`,
      "network"
    );
  } finally {
    clearTimeout(timeout);
  }
}
