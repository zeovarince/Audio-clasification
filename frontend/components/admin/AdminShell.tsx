"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { logout, me, type AdminUser } from "@/lib/admin-api";
import { adminNav } from "@/lib/admin-nav";
import { AdminIcon } from "./icons";

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === "/admin/login";
  const [user, setUser] = useState<AdminUser | null>(null);
  const [ready, setReady] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (isLogin) {
      setReady(true);
      return;
    }
    let active = true;
    me()
      .then((current) => {
        if (active) {
          setUser(current);
          setReady(true);
        }
      })
      .catch(() => {
        if (active) router.replace("/admin/login");
      });
    return () => {
      active = false;
    };
  }, [isLogin, pathname, router]);

  useEffect(() => {
    if (!mobileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileOpen]);

  const signOut = useCallback(async () => {
    try {
      await logout();
    } finally {
      router.replace("/admin/login");
      router.refresh();
    }
  }, [router]);

  if (isLogin) return <>{children}</>;
  if (!ready || !user) {
    return (
      <main className="adm-loading" aria-live="polite">
        <span className="adm-spinner" />
        <span>Memeriksa sesi admin...</span>
      </main>
    );
  }

  const activeGroup = adminNav.find((group) =>
    group.items.some((item) => item.href === pathname)
  );

  return (
    <div className="adm-app">
      <aside className="adm-rail" aria-label="Navigasi admin">
        <Link className="adm-logo" href="/admin" aria-label="SilentGuard Admin">
          <img src="/logosilent.png" alt="" />
        </Link>
        <nav className="adm-rail-nav">
          {adminNav.map((group) => {
            const active = activeGroup?.href === group.href;
            return (
              <div className="adm-rail-group" key={group.href}>
                <Link
                  className={"adm-rail-link" + (active ? " active" : "")}
                  href={group.href}
                  aria-label={group.label}
                  aria-haspopup="true"
                >
                  <AdminIcon name={group.icon} />
                </Link>
                <div className="adm-flyout">
                  <div className="adm-flyout-heading">
                    <span className="adm-flyout-icon"><AdminIcon name={group.icon} /></span>
                    <span><strong>{group.label}</strong><small>{group.description}</small></span>
                  </div>
                  <div className="adm-flyout-items">
                    {group.items.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={"adm-flyout-item" + (pathname === item.href ? " active" : "")}
                      >
                        <AdminIcon name={item.icon} size={17} />
                        <span><strong>{item.label}</strong><small>{item.description}</small></span>
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>
        <div className="adm-rail-profile">
          <button className="adm-avatar" type="button" aria-label={"Profil " + user.username}>
            {user.username.slice(0, 1).toUpperCase()}
          </button>
          <div className="adm-flyout adm-profile-flyout">
            <strong>{user.username}</strong>
            <small>Administrator</small>
            <Link href="/" target="_blank" rel="noreferrer"><AdminIcon name="external" size={16} /> Lihat Dashboard</Link>
            <button type="button" onClick={signOut}><AdminIcon name="logout" size={16} /> Keluar</button>
          </div>
        </div>
      </aside>

      <button
        type="button"
        className="adm-mobile-menu btn-ghost"
        aria-label="Buka navigasi"
        aria-expanded={mobileOpen}
        onClick={() => setMobileOpen(true)}
      >
        <AdminIcon name="menu" />
      </button>
      {mobileOpen && (
        <div className="adm-mobile-overlay" onClick={() => setMobileOpen(false)}>
          <aside className="adm-mobile-drawer" onClick={(event) => event.stopPropagation()}>
            <div className="adm-mobile-head">
              <div className="adm-mobile-brand"><img src="/logosilent.png" alt="" /><span>SilentGuard Lab<small>Panel Admin</small></span></div>
              <button type="button" className="btn-ghost" aria-label="Tutup navigasi" onClick={() => setMobileOpen(false)}><AdminIcon name="close" /></button>
            </div>
            <nav>
              {adminNav.flatMap((group) =>
                group.items.map((item) => (
                  <Link key={item.href} className={"adm-mobile-link" + (pathname === item.href ? " active" : "")} href={item.href} onClick={() => setMobileOpen(false)}>
                    <AdminIcon name={item.icon} /> <span>{item.label}<small>{item.description}</small></span>
                  </Link>
                ))
              )}
            </nav>
            <div className="adm-mobile-user"><span className="adm-avatar">{user.username.slice(0, 1).toUpperCase()}</span><span>{user.username}<small>Administrator</small></span><button className="btn-ghost" type="button" onClick={signOut}><AdminIcon name="logout" /> Keluar</button></div>
          </aside>
        </div>
      )}
      <main className="adm-main">
        <div className="adm-content">{children}</div>
      </main>
    </div>
  );
}
