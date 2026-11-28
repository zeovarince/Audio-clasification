/** Klien API yang khusus dipakai halaman dan komponen admin. */

import { API_URL } from "./config";
import type { GlobalSettings } from "./api";

export interface AdminUser {
  id: number;
  username: string;
}

export interface AdminLoginResponse {
  username: string;
  expires_at: string;
}

export interface AdminEvent {
  no: number;
  id: number;
  tanggal: string;
  hari: string;
  jam_mulai: string;
  jam_selesai: string | null;
  jam_puncak: string | null;
  durasi_ramai_detik: number;
  durasi_sangat_ramai_detik: number;
  level_tertinggi: "Menunggu" | "Peringatan 1" | "Peringatan 2";
  skor_puncak: number;
  skor_rata_rata: number;
  alarm_1: number;
  alarm_2: number;
  jam_alarm_pertama: string | null;
  detik_ke_alarm_pertama: number | null;
  rms_dbfs_rata_rata: number | null;
  rms_dbfs_maksimum: number | null;
  status_kejadian: "Selesai" | "Berlangsung" | "Terputus";
  ambang_1: number;
  ambang_2: number;
  mic_gain: number;
}

export interface AdminEventFilters {
  from?: string;
  to?: string;
  level?: AdminEvent["level_tertinggi"];
  status?: AdminEvent["status_kejadian"];
  page?: number;
  page_size?: number;
}

export interface AdminEventPage {
  items: AdminEvent[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export type AdminSettings = Omit<GlobalSettings, "updated_at">;
export type ExportFormat = "csv_id" | "csv";

export class AdminApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

async function jsonRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "same-origin",
    headers: {
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    let message = text || `Permintaan gagal (${response.status}).`;
    try {
      const payload: unknown = JSON.parse(text);
      if (
        typeof payload === "object" &&
        payload !== null &&
        "detail" in payload &&
        typeof payload.detail === "string"
      ) {
        message = payload.detail;
      }
    } catch {
      // Gunakan isi respons jika bukan JSON.
    }
    throw new AdminApiError(message, response.status);
  }
  return response.json() as Promise<T>;
}

export function login(
  username: string,
  password: string
): Promise<AdminLoginResponse> {
  return jsonRequest<AdminLoginResponse>("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
}

export function logout(): Promise<{ ok: boolean }> {
  return jsonRequest<{ ok: boolean }>("/auth/logout", { method: "POST" });
}

export function me(): Promise<AdminUser> {
  return jsonRequest<AdminUser>("/auth/me");
}

export function getAdminSettings(): Promise<GlobalSettings> {
  return jsonRequest<GlobalSettings>("/settings");
}

export function putSettings(settings: AdminSettings): Promise<GlobalSettings> {
  return jsonRequest<GlobalSettings>("/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
}

export function resetSettings(): Promise<GlobalSettings> {
  return jsonRequest<GlobalSettings>("/settings/reset", { method: "POST" });
}

function filterParams(filters: AdminEventFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.level) params.set("level", filters.level);
  if (filters.status) params.set("status", filters.status);
  return params;
}

export function listEvents(
  filters: AdminEventFilters = {}
): Promise<AdminEventPage> {
  const params = filterParams(filters);
  if (filters.page !== undefined) params.set("page", String(filters.page));
  if (filters.page_size !== undefined) {
    params.set("page_size", String(filters.page_size));
  }
  const query = params.toString();
  return jsonRequest<AdminEventPage>(
    `/admin/events${query ? `?${query}` : ""}`
  );
}

export function exportEventsUrl(
  filters: AdminEventFilters,
  format: ExportFormat
): string {
  const params = filterParams(filters);
  params.set("format", format);
  return `${API_URL}/admin/events/export?${params.toString()}`;
}
