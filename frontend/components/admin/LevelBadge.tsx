import type { AdminEvent } from "@/lib/admin-api";
import { AdminIcon } from "./icons";

const levelIcons: Record<AdminEvent["level_tertinggi"], "clock" | "bell" | "alert"> = {
  Menunggu: "clock",
  "Peringatan 1": "bell",
  "Peringatan 2": "alert",
};

export function LevelBadge({ level }: { level: AdminEvent["level_tertinggi"] }) {
  return (
    <span className={"adm-badge adm-level-" + level.replaceAll(" ", "-").toLowerCase()}>
      <AdminIcon name={levelIcons[level]} size={13} />
      {level}
    </span>
  );
}
