"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminApiError, listEvents, type AdminEvent, type AdminEventFilters, type AdminEventPage } from "@/lib/admin-api";
import { EventsTable } from "@/components/admin/EventsTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { AdminIcon } from "@/components/admin/icons";

type FilterForm = Pick<AdminEventFilters, "from" | "to" | "level" | "status">;

const blankFilters: FilterForm = { from: "", to: "", level: undefined, status: undefined };

export default function CrowdHistoryPage() {
  const router = useRouter();
  const [form, setForm] = useState<FilterForm>(blankFilters);
  const [filters, setFilters] = useState<FilterForm>(blankFilters);
  const [result, setResult] = useState<AdminEventPage | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const params = useMemo<AdminEventFilters>(() => ({
    ...filters,
    from: filters.from || undefined,
    to: filters.to || undefined,
    page,
    page_size: 25,
  }), [filters, page]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setResult(await listEvents(params));
    } catch (reason) {
      if (reason instanceof AdminApiError && reason.status === 401) router.replace("/admin/login");
      else setError(reason instanceof Error ? reason.message : "Riwayat tidak dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, [params, router]);

  useEffect(() => { void load(); }, [load]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (form.from && form.to && form.from > form.to) {
      setError("Tanggal awal tidak boleh setelah tanggal akhir.");
      return;
    }
    setPage(1);
    setFilters({ ...form });
  }

  function reset() {
    setForm(blankFilters);
    setFilters(blankFilters);
    setPage(1);
    setError("");
  }

  const exportQuery = new URLSearchParams();
  if (filters.from) exportQuery.set("from", filters.from);
  if (filters.to) exportQuery.set("to", filters.to);
  if (filters.level) exportQuery.set("level", filters.level);
  if (filters.status) exportQuery.set("status", filters.status);
  const exportHref = "/admin/keramaian/ekspor" + (exportQuery.size ? "?" + exportQuery.toString() : "");

  return (
    <div className="adm-page adm-wide-page">
      <PageHeader title="Riwayat Keramaian" breadcrumb={["Admin", "Data Keramaian", "Riwayat"]} description="Cari dan tinjau kejadian yang tercatat." />
      <section className="glass-card adm-history-card">
        <div className="adm-card-heading adm-history-heading">
          <div><h2>Riwayat Keramaian <span className="adm-count-pill">{result?.total ?? "…" } data</span></h2><p>Urutan kejadian terbaru ditampilkan lebih dahulu.</p></div>
          <div className="adm-inline-actions">
            <button type="button" className="btn-ghost" onClick={() => void load()} disabled={loading}><AdminIcon name="refresh" size={16} /> Muat ulang</button>
            <Link className="adm-soft-button" href={exportHref}><AdminIcon name="download" size={16} /> Ekspor</Link>
          </div>
        </div>
        <form className="adm-filters" onSubmit={submit}>
          <label>Tanggal dari<input type="date" value={form.from ?? ""} onChange={(event) => setForm({ ...form, from: event.target.value })} /></label>
          <label>Tanggal sampai<input type="date" value={form.to ?? ""} onChange={(event) => setForm({ ...form, to: event.target.value })} /></label>
          <label>Level<select value={form.level ?? ""} onChange={(event) => setForm({ ...form, level: (event.target.value || undefined) as AdminEvent["level_tertinggi"] | undefined })}><option value="">Semua</option><option>Menunggu</option><option>Peringatan 1</option><option>Peringatan 2</option></select></label>
          <label>Status<select value={form.status ?? ""} onChange={(event) => setForm({ ...form, status: (event.target.value || undefined) as AdminEvent["status_kejadian"] | undefined })}><option value="">Semua</option><option>Berlangsung</option><option>Selesai</option><option>Terputus</option></select></label>
          <div className="adm-filter-actions"><button className="btn-ghost" type="submit">Terapkan</button><button className="btn-ghost" type="button" onClick={reset}>Reset filter</button></div>
        </form>
        {error && <div className="error-banner" role="alert"><AdminIcon name="alert" />{error}<button type="button" className="btn-ghost" onClick={() => void load()}>Coba lagi</button></div>}
        {loading && <div className="adm-empty">Memuat riwayat...</div>}
        {!loading && result && result.items.length === 0 && <div className="adm-empty"><AdminIcon name="activity" size={30} /><strong>{result.total ? "Tidak ada kejadian pada filter ini." : "Belum ada kejadian keramaian"}</strong><span>Coba ubah filter atau mulai pemantauan dari dashboard.</span><button type="button" className="btn-ghost" onClick={reset}>Reset filter</button></div>}
        {!loading && result && result.items.length > 0 && <EventsTable items={result.items} total={result.total} page={result.page} totalPages={result.total_pages} onPage={setPage} />}
      </section>
    </div>
  );
}
