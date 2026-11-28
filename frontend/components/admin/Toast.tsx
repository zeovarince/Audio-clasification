"use client";

import { useEffect } from "react";
import { AdminIcon } from "./icons";

export type ToastKind = "success" | "error" | "info";

export function Toast({
  kind,
  message,
  onClose,
}: {
  kind: ToastKind;
  message: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 4000);
    return () => window.clearTimeout(timer);
  }, [message, onClose]);

  return (
    <div className={"adm-toast adm-toast-" + kind} role={kind === "error" ? "alert" : "status"}>
      <AdminIcon name={kind === "success" ? "check" : kind === "error" ? "alert" : "activity"} />
      <span>{message}</span>
      <button type="button" aria-label="Tutup notifikasi" onClick={onClose}>
        <AdminIcon name="close" size={16} />
      </button>
    </div>
  );
}
