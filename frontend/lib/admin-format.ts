import type { AdminEvent } from "./admin-api";

export const eventColumns: {
  key: keyof AdminEvent;
  label: string;
  kind?: "number" | "decimal1" | "decimal2" | "date" | "time" | "level" | "status";
}[] = [
  { key: "no", label: "No", kind: "number" },
  { key: "tanggal", label: "Tanggal", kind: "date" },
  { key: "hari", label: "Hari" },
  { key: "jam_mulai", label: "Jam Mulai", kind: "time" },
  { key: "jam_selesai", label: "Jam Selesai", kind: "time" },
  { key: "jam_puncak", label: "Jam Puncak", kind: "time" },
  { key: "durasi_ramai_detik", label: "Durasi Ramai (dtk)", kind: "number" },
  { key: "durasi_sangat_ramai_detik", label: "Durasi Sangat Ramai (dtk)", kind: "number" },
  { key: "level_tertinggi", label: "Level Tertinggi", kind: "level" },
  { key: "skor_puncak", label: "Skor Puncak (%)", kind: "number" },
  { key: "skor_rata_rata", label: "Skor Rata-rata (%)", kind: "decimal1" },
  { key: "alarm_1", label: "Alarm 1", kind: "number" },
  { key: "alarm_2", label: "Alarm 2", kind: "number" },
  { key: "jam_alarm_pertama", label: "Jam Alarm Pertama", kind: "time" },
  { key: "detik_ke_alarm_pertama", label: "Ke Alarm Pertama (dtk)", kind: "decimal1" },
  { key: "rms_dbfs_rata_rata", label: "RMS Rata-rata (dBFS)", kind: "decimal2" },
  { key: "rms_dbfs_maksimum", label: "RMS Maks (dBFS)", kind: "decimal2" },
  { key: "status_kejadian", label: "Status", kind: "status" },
  { key: "ambang_1", label: "Ambang 1 (%)", kind: "number" },
  { key: "ambang_2", label: "Ambang 2 (%)", kind: "number" },
  { key: "mic_gain", label: "Gain Mic", kind: "decimal1" },
];

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "-";
  return value.toLocaleString("id-ID", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "-";
  const date = new Date(value + "T00:00:00");
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatCell(event: AdminEvent, key: keyof AdminEvent, kind?: string): string {
  const value = event[key];
  if (value === null || value === undefined || value === "") return "-";
  if (kind === "date") return formatDate(String(value));
  if (kind === "number" && typeof value === "number") return formatNumber(value);
  if (kind === "decimal1" && typeof value === "number") return formatNumber(value, 1);
  if (kind === "decimal2" && typeof value === "number") return formatNumber(value, 2);
  return String(value);
}
