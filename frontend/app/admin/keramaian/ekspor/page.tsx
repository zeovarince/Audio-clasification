"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminApiError, exportEventsUrl, listEvents, type AdminEvent, type AdminEventFilters, type ExportFormat } from "@/lib/admin-api";
import { eventColumns, formatDate, formatNumber } from "@/lib/admin-format";
import { PageHeader } from "@/components/admin/PageHeader";
import { AdminIcon } from "@/components/admin/icons";

type ExportFilters = Pick<AdminEventFilters, "from" | "to" | "level" | "status">;

export default function CrowdExportPage() {
  const router = useRouter();
  const [form, setForm] = useState<ExportFilters>({ from: "", to: "", level: undefined, status: undefined });
  const [filters, setFilters] = useState<ExportFilters>({ from: "", to: "", level: undefined, status: undefined });
  const [format, setFormat] = useState<ExportFormat>("csv_id");
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initial: ExportFilters = {
      from: params.get("from") ?? "",
      to: params.get("to") ?? "",
      level: (params.get("level") as AdminEvent["level_tertinggi"] | null) ?? undefined,
      status: (params.get("status") as AdminEvent["status_kejadian"] | null) ?? undefined,
    };
    setForm(initial);
    setFilters(initial);
  }, []);

  const loadCount = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await listEvents({
        ...filters,
        from: filters.from || undefined,
        to: filters.to || undefined,
        page_size: 1,
      });
      setCount(result.total);
    } catch (reason) {
      if (reason instanceof AdminApiError && reason.status === 401) router.replace("/admin/login");
      else setError(reason instanceof Error ? reason.message : "Ringkasan ekspor tidak dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, [filters, router]);

  useEffect(() => { void loadCount(); }, [loadCount]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (form.from && form.to && form.from > form.to) {
      setError("Tanggal awal tidak boleh setelah tanggal akhir.");
      return;
    }
    setFilters({ ...form });
  }

  const query = {
    ...filters,
    from: filters.from || undefined,
    to: filters.to || undefined,
  };

  return (
    <div className="adm-page">
      <PageHeader title="Ekspor Data" breadcrumb={["Admin", "Data Keramaian", "Ekspor"]} description="Pilih filter dan format file CSV." />
      {error && <div className="error-banner" role="alert"><AdminIcon name="alert" />{error}</div>}
      <div className="adm-export-layout">
        <div className="adm-export-main">
          <section className="glass-card">
            <div className="adm-card-heading"><div><h2>Filter Data</h2><p>Filter yang diterapkan menentukan jumlah baris dan isi berkas.</p></div></div>
            <form className="adm-filters adm-export-filters" onSubmit={apply}>
              <label>Tanggal dari<input type="date" value={form.from ?? ""} onChange={(event) => setForm({ ...form, from: event.target.value })} /></label>
              <label>Tanggal sampai<input type="date" value={form.to ?? ""} onChange={(event) => setForm({ ...form, to: event.target.value })} /></label>
              <label>Level<select value={form.level ?? ""} onChange={(event) => setForm({ ...form, level: (event.target.value || undefined) as AdminEvent["level_tertinggi"] | undefined })}><option value="">Semua</option><option>Menunggu</option><option>Peringatan 1</option><option>Peringatan 2</option></select></label>
              <label>Status<select value={form.status ?? ""} onChange={(event) => setForm({ ...form, status: (event.target.value || undefined) as AdminEvent["status_kejadian"] | undefined })}><option value="">Semua</option><option>Berlangsung</option><option>Selesai</option><option>Terputus</option></select></label>
              <div className="adm-filter-actions"><button className="btn-ghost" type="submit">Terapkan filter</button></div>
            </form>
          </section>
          <section className="glass-card">
            <div className="adm-card-heading"><div><h2>Format</h2><p>CSV menggunakan UTF-8 dengan BOM agar teks terbaca di aplikasi spreadsheet.</p></div></div>
            <div className="adm-format-options">
              <label className={"adm-format-option" + (format === "csv_id" ? " active" : "")}><input type="radio" name="csv-format" checked={format === "csv_id"} onChange={() => setFormat("csv_id")} /><span><strong>CSV untuk Excel Indonesia</strong><small>Pemisah titik koma dan desimal koma.</small></span></label>
              <label className={"adm-format-option" + (format === "csv" ? " active" : "")}><input type="radio" name="csv-format" checked={format === "csv"} onChange={() => setFormat("csv")} /><span><strong>CSV standar</strong><small>Pemisah koma dan desimal titik.</small></span></label>
            </div>
          </section>
        </div>
        <aside className="glass-card adm-export-summary">
          <div className="adm-card-heading"><div><h2>Ringkasan Ekspor</h2><p>Periksa hasil sebelum diunduh.</p></div></div>
          <div className="adm-export-count"><strong>{loading ? "…" : formatNumber(count)}</strong><span>baris akan diekspor</span></div>
          <dl>
            <div><dt>Rentang tanggal</dt><dd>{filters.from ? formatDate(filters.from) : "Awal data"} – {filters.to ? formatDate(filters.to) : "Hari ini"}</dd></div>
            <div><dt>Contoh nama file</dt><dd className="adm-mono">silentguard-keramaian-YYYYMMDD-HHMMSS.csv</dd></div>
          </dl>
          <details className="adm-columns-details"><summary>Daftar 21 kolom</summary><ol>{eventColumns.map((column) => <li key={column.key}>{column.label}</li>)}</ol></details>
          <a className="btn-primary adm-download-button" href={loading || count === 0 ? undefined : exportEventsUrl(query, format)} download aria-disabled={loading || count === 0} tabIndex={loading || count === 0 ? -1 : 0}>
            <AdminIcon name="download" /> Unduh CSV
          </a>
          {count === 0 && !loading && <small className="adm-no-export">Tidak ada data pada filter ini.</small>}
        </aside>
      </div>
    </div>
  );
}
