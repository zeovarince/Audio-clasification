"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminApiError, listEvents, type AdminEvent } from "@/lib/admin-api";
import { formatDate, formatNumber } from "@/lib/admin-format";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { LevelBadge } from "@/components/admin/LevelBadge";
import { AdminIcon } from "@/components/admin/icons";
import { useRouter } from "next/navigation";

export default function AdminOverviewPage() {
  const router = useRouter();
  const [latest, setLatest] = useState<AdminEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [all, ongoing, recent] = await Promise.all([
        listEvents({ page_size: 1 }),
        listEvents({ status: "Berlangsung", page_size: 1 }),
        listEvents({ page_size: 5 }),
      ]);
      setTotal(all.total);
      setActive(ongoing.total);
      setLatest(recent.items);
    } catch (reason) {
      if (reason instanceof AdminApiError && reason.status === 401) {
        router.replace("/admin/login");
        return;
      }
      setError(reason instanceof Error ? reason.message : "Riwayat tidak dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="adm-page">
      <PageHeader title="Ringkasan" breadcrumb={["Admin", "Ringkasan"]} description="Pantau kejadian keramaian dan pengaturan SilentGuard Lab." eyebrow />
      <section className="adm-metrics">
        <article className="glass-card adm-metric">
          <span>Total kejadian</span><AdminIcon name="activity" />
          <strong>{loading ? "…" : formatNumber(total)}</strong>
          <small>Seluruh kejadian yang tercatat</small>
        </article>
        <article className="glass-card adm-metric">
          <span>Sedang berlangsung</span><AdminIcon name="clock" />
          <strong>{loading ? "…" : formatNumber(active)}</strong>
          <small>Kejadian yang masih aktif</small>
        </article>
        <article className="glass-card adm-metric">
          <span>Pengaturan</span><AdminIcon name="settings" />
          <strong>Alarm</strong>
          <small>Atur ambang dan sensitivitas</small>
          <Link className="adm-card-link" href="/admin/pengaturan">Buka pengaturan <AdminIcon name="chevron-right" size={15} /></Link>
        </article>
        <article className="glass-card adm-metric">
          <span>Riwayat</span><AdminIcon name="list" />
          <strong>{loading ? "…" : "21 kolom"}</strong>
          <small>Filter dan unduh data kejadian</small>
          <Link className="adm-card-link" href="/admin/keramaian">Buka riwayat <AdminIcon name="chevron-right" size={15} /></Link>
        </article>
      </section>
      <section className="glass-card adm-recent-card">
        <div className="adm-card-heading">
          <div><h2>Kejadian Terbaru</h2><p>Data terbaru yang diterima backend.</p></div>
          <div className="adm-inline-actions">
            <button type="button" className="btn-ghost" onClick={() => void load()} disabled={loading}><AdminIcon name="refresh" size={16} /> Muat ulang</button>
            <Link href="/admin/keramaian" className="adm-soft-button">Lihat semua</Link>
          </div>
        </div>
        {error && <div className="error-banner" role="alert"><AdminIcon name="alert" />{error}<button className="btn-ghost" onClick={() => void load()}>Coba lagi</button></div>}
        {loading ? <div className="adm-empty">Memuat kejadian...</div> : latest.length === 0 ? (
          <div className="adm-empty"><AdminIcon name="activity" size={30} /><strong>Belum ada kejadian keramaian</strong><span>Kejadian muncul setelah dashboard mendeteksi keramaian.</span><Link className="btn-ghost" href="/">Lihat Dashboard</Link></div>
        ) : (
          <div className="adm-table-wrap"><table className="adm-table adm-recent-table"><thead><tr><th>Tanggal</th><th>Mulai</th><th>Level Tertinggi</th><th>Skor Puncak</th><th>Status</th></tr></thead><tbody>
            {latest.map((event) => <tr key={event.id}><td>{formatDate(event.tanggal)}</td><td className="adm-mono">{event.jam_mulai}</td><td><LevelBadge level={event.level_tertinggi} /></td><td className="adm-number">{formatNumber(event.skor_puncak)}%</td><td><StatusBadge status={event.status_kejadian} /></td></tr>)}
          </tbody></table></div>
        )}
      </section>
    </div>
  );
}
