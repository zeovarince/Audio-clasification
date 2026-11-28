"use client";

import { useState } from "react";
import type { AdminEvent } from "@/lib/admin-api";
import { eventColumns, formatCell } from "@/lib/admin-format";
import { LevelBadge } from "./LevelBadge";
import { StatusBadge } from "./StatusBadge";
import { AdminIcon } from "./icons";

function Cell({ event, column }: { event: AdminEvent; column: (typeof eventColumns)[number] }) {
  if (column.kind === "level") return <LevelBadge level={event.level_tertinggi} />;
  if (column.kind === "status") return <StatusBadge status={event.status_kejadian} />;
  const value = formatCell(event, column.key, column.kind);
  return <span className={column.kind === "time" ? "adm-mono" : column.kind?.startsWith("decimal") || column.kind === "number" ? "adm-number" : ""}>{column.key === "mic_gain" && value !== "-" ? value + "x" : value}</span>;
}

export function EventsTable({
  items,
  total,
  page,
  totalPages,
  onPage,
}: {
  items: AdminEvent[];
  total: number;
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  const [selected, setSelected] = useState<AdminEvent | null>(null);
  const start = total === 0 ? 0 : (page - 1) * 25 + 1;
  const end = Math.min(page * 25, total);

  return (
    <>
      <div className="adm-table-wrap adm-desktop-table">
        <table className="adm-table adm-events-table">
          <thead><tr>{eventColumns.map((column, index) => <th key={column.key} className={index < 2 ? "adm-sticky-col sticky-" + index : ""}>{column.label}</th>)}</tr></thead>
          <tbody>{items.map((event) => (
            <tr key={event.id} tabIndex={0} onClick={() => setSelected(event)} onKeyDown={(keyEvent) => { if (keyEvent.key === "Enter") setSelected(event); }}>
              {eventColumns.map((column, index) => <td key={column.key} className={index < 2 ? "adm-sticky-col sticky-" + index : ""}><Cell event={event} column={column} /></td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="adm-mobile-events">
        {items.map((event) => (
          <button type="button" className="adm-event-card" key={event.id} onClick={() => setSelected(event)}>
            <span className="adm-event-card-date">{formatCell(event, "tanggal", "date")} · {event.jam_mulai}</span>
            <span><LevelBadge level={event.level_tertinggi} /><StatusBadge status={event.status_kejadian} /></span>
            <strong>Skor puncak {formatCell(event, "skor_puncak", "number")}%</strong>
          </button>
        ))}
      </div>
      <footer className="adm-pagination">
        <span>Menampilkan {start}-{end} dari {total}</span>
        <div>
          <button type="button" aria-label="Halaman sebelumnya" className="adm-page-number" disabled={page <= 1} onClick={() => onPage(page - 1)}><AdminIcon name="chevron-left" size={16} /></button>
          {Array.from({ length: Math.max(1, Math.min(totalPages, 5)) }, (_, index) => {
            const startPage = Math.max(1, Math.min(page - 2, totalPages - 4));
            const pageNumber = startPage + index;
            return pageNumber <= totalPages ? <button type="button" key={pageNumber} aria-current={pageNumber === page ? "page" : undefined} className={"adm-page-number" + (pageNumber === page ? " active" : "")} onClick={() => onPage(pageNumber)}>{pageNumber}</button> : null;
          })}
          <button type="button" aria-label="Halaman berikutnya" className="adm-page-number" disabled={page >= totalPages} onClick={() => onPage(page + 1)}><AdminIcon name="chevron-right" size={16} /></button>
        </div>
      </footer>
      {selected && (
        <div className="adm-modal-overlay" role="presentation" onMouseDown={() => setSelected(null)}>
          <section className="adm-detail-dialog glass-card" role="dialog" aria-modal="true" aria-label="Detail kejadian" onMouseDown={(event) => event.stopPropagation()}>
            <div className="adm-card-heading"><div><h2>Detail Kejadian</h2><p>{formatCell(selected, "tanggal", "date")} · {selected.hari}</p></div><button type="button" className="btn-ghost" aria-label="Tutup detail" onClick={() => setSelected(null)}><AdminIcon name="close" /></button></div>
            <div className="adm-detail-grid">{eventColumns.map((column) => <div key={column.key}><span>{column.label}</span><strong><Cell event={selected} column={column} /></strong></div>)}</div>
          </section>
        </div>
      )}
    </>
  );
}
