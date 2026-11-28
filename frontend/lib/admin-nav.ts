export type AdminIconName =
  | "dashboard"
  | "settings"
  | "activity"
  | "list"
  | "download"
  | "external"
  | "logout"
  | "menu"
  | "close"
  | "check"
  | "clock"
  | "bell"
  | "alert"
  | "wifi-off"
  | "refresh"
  | "chevron-left"
  | "chevron-right";

export interface AdminNavItem {
  label: string;
  description: string;
  href: string;
  icon: AdminIconName;
}

export interface AdminNavGroup {
  label: string;
  description: string;
  href: string;
  icon: AdminIconName;
  items: AdminNavItem[];
}

export const adminNav: AdminNavGroup[] = [
  {
    label: "Ringkasan",
    description: "Ringkasan kejadian keramaian terbaru.",
    href: "/admin",
    icon: "dashboard",
    items: [
      {
        label: "Ringkasan",
        description: "Kondisi dan kejadian terbaru.",
        href: "/admin",
        icon: "dashboard",
      },
    ],
  },
  {
    label: "Pengaturan",
    description: "Ambang alarm, waktu, dan sensitivitas mikrofon.",
    href: "/admin/pengaturan",
    icon: "settings",
    items: [
      {
        label: "Pengaturan Alarm",
        description: "Atur ambang dan waktu alarm.",
        href: "/admin/pengaturan",
        icon: "settings",
      },
    ],
  },
  {
    label: "Data Keramaian",
    description: "Riwayat kejadian dan ekspor data.",
    href: "/admin/keramaian",
    icon: "activity",
    items: [
      {
        label: "Riwayat Keramaian",
        description: "Semua kejadian yang tercatat.",
        href: "/admin/keramaian",
        icon: "list",
      },
      {
        label: "Ekspor Data",
        description: "Unduh data sebagai CSV.",
        href: "/admin/keramaian/ekspor",
        icon: "download",
      },
    ],
  },
];
