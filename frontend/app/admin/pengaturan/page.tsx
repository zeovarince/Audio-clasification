"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AdminApiError,
  getAdminSettings,
  putSettings,
  resetSettings,
  type AdminSettings,
} from "@/lib/admin-api";
import { PageHeader } from "@/components/admin/PageHeader";
import { SettingField } from "@/components/admin/SettingField";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { Toast, type ToastKind } from "@/components/admin/Toast";
import { AdminIcon } from "@/components/admin/icons";

const defaultSettings: AdminSettings = {
  threshold1: 60,
  threshold2: 75,
  calmHoldSeconds: 3,
  confirmDelaySeconds: 3,
  alarmRepeatSeconds: 10,
  micGain: 2.5,
};

function editable(settings: Awaited<ReturnType<typeof getAdminSettings>>): AdminSettings {
  return {
    threshold1: settings.threshold1,
    threshold2: settings.threshold2,
    calmHoldSeconds: settings.calmHoldSeconds,
    confirmDelaySeconds: settings.confirmDelaySeconds,
    alarmRepeatSeconds: settings.alarmRepeatSeconds,
    micGain: settings.micGain,
  };
}

export default function AdminSettingsPage() {
  const router = useRouter();
  const [settings, setSettings] = useState<AdminSettings>(defaultSettings);
  const [saved, setSaved] = useState<AdminSettings>(defaultSettings);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ kind: ToastKind; message: string } | null>(null);
  const changed = useMemo(() => JSON.stringify(settings) !== JSON.stringify(saved), [settings, saved]);
  const thresholdError = settings.threshold2 <= settings.threshold1
    ? "Ambang Alarm 2 harus lebih besar dari Ambang Alarm 1."
    : "";

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await getAdminSettings();
      const value = editable(result);
      setSettings(value);
      setSaved(value);
      setUpdatedAt(result.updated_at);
    } catch (reason) {
      if (reason instanceof AdminApiError && reason.status === 401) router.replace("/admin/login");
      else setError(reason instanceof Error ? reason.message : "Pengaturan tidak dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  function change<K extends keyof AdminSettings>(key: K, value: AdminSettings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      const result = await putSettings(settings);
      const value = editable(result);
      setSettings(value);
      setSaved(value);
      setUpdatedAt(result.updated_at);
      setToast({ kind: "success", message: "Pengaturan tersimpan. Dashboard menerapkannya dalam beberapa detik." });
    } catch (reason) {
      if (reason instanceof AdminApiError && reason.status === 401) router.replace("/admin/login");
      else {
        const message = reason instanceof Error ? reason.message : "Pengaturan gagal disimpan.";
        setError(message);
        setToast({ kind: "error", message });
      }
    } finally {
      setSaving(false);
    }
  }

  async function restoreDefaults() {
    setResetting(true);
    setError("");
    try {
      const result = await resetSettings();
      const value = editable(result);
      setSettings(value);
      setSaved(value);
      setUpdatedAt(result.updated_at);
      setConfirmReset(false);
      setToast({ kind: "success", message: "Pengaturan dikembalikan ke nilai bawaan." });
    } catch (reason) {
      if (reason instanceof AdminApiError && reason.status === 401) router.replace("/admin/login");
      else setError(reason instanceof Error ? reason.message : "Pengaturan gagal direset.");
    } finally {
      setResetting(false);
    }
  }

  const fields: {
    key: keyof AdminSettings;
    label: string;
    description: string;
    min: number;
    max: number;
    step?: number;
    unit: string;
  }[] = [
    { key: "threshold1", label: "Ambang Alarm 1", description: "Memicu peringatan pertama saat skor melewati ambang.", min: 10, max: 99, unit: "%" },
    { key: "threshold2", label: "Ambang Alarm 2", description: "Memicu peringatan prioritas tinggi.", min: 11, max: 100, unit: "%" },
    { key: "calmHoldSeconds", label: "Waktu Tenang", description: "Durasi skor harus berada di bawah Ambang 1 sebelum kembali tenang.", min: 1, max: 30, unit: "dtk" },
    { key: "confirmDelaySeconds", label: "Jeda Konfirmasi", description: "Waktu tunggu sebelum peringatan pertama diputar.", min: 0, max: 30, unit: "dtk" },
    { key: "alarmRepeatSeconds", label: "Pengulangan Alarm", description: "Jeda pengulangan selama ruang masih ramai.", min: 5, max: 60, unit: "dtk" },
    { key: "micGain", label: "Sensitivitas Mikrofon", description: "Penguatan sinyal mikrofon sebelum diklasifikasikan.", min: 0.5, max: 5, step: 0.1, unit: "x" },
  ];

  return (
    <div className="adm-page">
      <PageHeader title="Pengaturan Alarm" breadcrumb={["Admin", "Pengaturan"]} description="Atur ambang dan perilaku alarm untuk semua pengunjung." />
      <section className="glass-card adm-settings-card">
        <div className="adm-card-heading">
          <div><h2>Pengaturan Global</h2><p>Perubahan diterapkan pada dashboard dalam beberapa detik.</p></div>
          <span className="adm-updated">Terakhir diubah {updatedAt ? new Date(updatedAt).toLocaleString("id-ID") : "belum tersedia"}</span>
        </div>
        {error && <div className="error-banner" role="alert"><AdminIcon name="alert" />{error}</div>}
        {loading ? <div className="adm-empty">Memuat pengaturan...</div> : (
          <div className="adm-setting-list">
            {fields.map((field) => (
              <div key={field.key}>
                <SettingField
                  id={"setting-" + field.key}
                  label={field.label}
                  description={field.description}
                  value={settings[field.key]}
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  unit={field.unit}
                  disabled={saving || resetting}
                  onChange={(value) => change(field.key, value)}
                />
                {field.key === "threshold2" && thresholdError && <p className="adm-field-error"><AdminIcon name="alert" size={14} />{thresholdError}</p>}
              </div>
            ))}
          </div>
        )}
        <div className="adm-settings-actions">
          <button type="button" className="adm-danger-outline" disabled={loading || saving || resetting} onClick={() => setConfirmReset(true)}>Kembalikan Default</button>
          <button type="button" className="btn-primary" disabled={loading || saving || resetting || !changed || Boolean(thresholdError)} onClick={() => void save()}>
            {saving ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </section>
      {toast && <Toast kind={toast.kind} message={toast.message} onClose={() => setToast(null)} />}
      {confirmReset && <ConfirmDialog title="Kembalikan pengaturan?" message="Semua pengaturan akan kembali ke nilai bawaan." confirmLabel="Kembalikan Default" busy={resetting} onCancel={() => setConfirmReset(false)} onConfirm={() => void restoreDefaults()} />}
    </div>
  );
}
