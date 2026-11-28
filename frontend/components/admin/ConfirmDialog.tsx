"use client";

import { useEffect, useRef } from "react";
import { AdminIcon } from "./icons";

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  busy = false,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="adm-modal-overlay" role="presentation" onMouseDown={onCancel}>
      <section className="adm-confirm glass-card" role="dialog" aria-modal="true" aria-labelledby="adm-confirm-title" onMouseDown={(event) => event.stopPropagation()}>
        <span className="adm-confirm-icon"><AdminIcon name="alert" size={24} /></span>
        <h2 id="adm-confirm-title">{title}</h2>
        <p>{message}</p>
        <div className="adm-confirm-actions">
          <button type="button" className="btn-ghost" ref={cancelRef} disabled={busy} onClick={onCancel}>Batal</button>
          <button type="button" className="adm-danger-button" disabled={busy} onClick={onConfirm}>{busy ? "Memproses..." : confirmLabel}</button>
        </div>
      </section>
    </div>
  );
}
