"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { healthCheck } from "@/lib/api";

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  threshold1: number;
  threshold2: number;
  calmHoldSeconds: number;
  confirmDelaySeconds: number;
  alarmRepeatSeconds: number;
  micGain: number;
}

interface ConnectionResult {
  ok: boolean;
  message: string;
}

const rowStyle = {
  display: "flex",
  justifyContent: "space-between",
  gap: "20px",
  padding: "14px 0",
  borderBottom: "1px solid var(--color-glass-edge)",
} as const;

const valueStyle = {
  fontFamily: "var(--font-mono)",
  color: "var(--color-frost-glow)",
  textAlign: "right" as const,
};

export default function SettingsDrawer({
  isOpen,
  onClose,
  threshold1,
  threshold2,
  calmHoldSeconds,
  confirmDelaySeconds,
  alarmRepeatSeconds,
  micGain,
}: SettingsDrawerProps) {
  const [connectionResult, setConnectionResult] =
    useState<ConnectionResult | null>(null);
  const [connectionLoading, setConnectionLoading] = useState(false);

  const testConnection = useCallback(async () => {
    setConnectionLoading(true);
    setConnectionResult(null);
    try {
      const result = await healthCheck();
      const modelName = result.model_version ?? "model";
      setConnectionResult({
        ok: result.model_loaded,
        message: result.model_loaded
          ? `Koneksi siap. Model ${modelName} aktif.`
          : "Koneksi tersedia, model belum dimuat.",
      });
    } catch (error) {
      setConnectionResult({
        ok: false,
        message:
          error instanceof Error
            ? `Koneksi gagal. ${error.message}`
            : "Koneksi gagal. Silakan coba lagi.",
      });
    } finally {
      setConnectionLoading(false);
    }
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isOpen) onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isOpen, onClose]);

  return (
    <>
      <div
        className={`drawer-overlay ${isOpen ? "open" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className={`drawer-panel ${isOpen ? "open" : ""}`}
        role="dialog"
        aria-label="Pengaturan"
        aria-modal={isOpen}
        aria-hidden={!isOpen}
        inert={!isOpen}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "12px",
          }}
        >
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "24px",
              fontWeight: 500,
              margin: 0,
              color: "var(--color-ice-highlight)",
            }}
          >
            Pengaturan
          </h2>
          <button
            className="btn-ghost"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            style={{ padding: "8px" }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <p style={{ color: "var(--color-fog-veil)", lineHeight: 1.6 }}>
          Nilai aktif berlaku untuk semua pengunjung. Pengaturan ini diatur oleh
          admin.
        </p>

        <dl style={{ margin: "24px 0 28px" }}>
          <div style={rowStyle}>
            <dt>Ambang Alarm 1</dt>
            <dd style={{ ...valueStyle, margin: 0 }}>{threshold1}%</dd>
          </div>
          <div style={rowStyle}>
            <dt>Ambang Alarm 2</dt>
            <dd style={{ ...valueStyle, margin: 0 }}>{threshold2}%</dd>
          </div>
          <div style={rowStyle}>
            <dt>Jeda konfirmasi</dt>
            <dd style={{ ...valueStyle, margin: 0 }}>{confirmDelaySeconds} detik</dd>
          </div>
          <div style={rowStyle}>
            <dt>Pengulangan alarm</dt>
            <dd style={{ ...valueStyle, margin: 0 }}>{alarmRepeatSeconds} detik</dd>
          </div>
          <div style={rowStyle}>
            <dt>Tahan tenang</dt>
            <dd style={{ ...valueStyle, margin: 0 }}>{calmHoldSeconds} detik</dd>
          </div>
          <div style={rowStyle}>
            <dt>Sensitivitas mikrofon</dt>
            <dd style={{ ...valueStyle, margin: 0 }}>{micGain.toFixed(1)}x</dd>
          </div>
        </dl>

        <Link
          className="btn-ghost"
          href="/admin"
          onClick={onClose}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            textDecoration: "none",
            marginBottom: "30px",
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z" />
            <path d="M9 12l2 2 4-4" />
          </svg>
          Masuk Admin
        </Link>

        <section aria-labelledby="connection-title">
          <h3
            id="connection-title"
            style={{
              fontSize: "14px",
              fontWeight: 600,
              color: "var(--color-moon-mist)",
              marginBottom: "12px",
            }}
          >
            Koneksi backend
          </h3>
          <button
            className="btn-ghost"
            onClick={testConnection}
            disabled={connectionLoading}
            style={{ padding: "8px 14px" }}
          >
            <span aria-hidden="true">{connectionLoading ? "…" : "↻"}</span>
            <span>{connectionLoading ? "Memeriksa koneksi..." : "Tes Koneksi"}</span>
          </button>
          {connectionResult && (
            <p
              role="status"
              aria-live="polite"
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "8px",
                marginTop: "14px",
                color: connectionResult.ok
                  ? "var(--color-frost-glow)"
                  : "var(--color-status-alert)",
                fontSize: "13px",
                lineHeight: 1.5,
              }}
            >
              <span aria-hidden="true">{connectionResult.ok ? "✓" : "!"}</span>
              <span>{connectionResult.message}</span>
            </p>
          )}
        </section>
      </aside>
    </>
  );
}
