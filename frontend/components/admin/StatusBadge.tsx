import type { AdminEvent } from "@/lib/admin-api";
import { AdminIcon } from "./icons";

const statusIcons: Record<AdminEvent["status_kejadian"], "check" | "activity" | "wifi-off"> = {
  Selesai: "check",
  Berlangsung: "activity",
  Terputus: "wifi-off",
};

export function StatusBadge({ status }: { status: AdminEvent["status_kejadian"] }) {
  return (
    <span className={"adm-badge adm-status-" + status.toLowerCase()}>
      <AdminIcon name={statusIcons[status]} size={13} />
      {status}
    </span>
  );
}
