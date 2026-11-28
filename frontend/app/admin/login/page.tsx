"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminApiError, login, me } from "@/lib/admin-api";
import { AdminIcon } from "@/components/admin/icons";

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    me().then(() => router.replace("/admin")).catch(() => undefined);
  }, [router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(username.trim(), password);
      router.replace("/admin");
      router.refresh();
    } catch (reason) {
      setError(
        reason instanceof AdminApiError && reason.status === 429
          ? reason.message
          : "Username atau password salah."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="adm-login-page">
      <section className="glass-card adm-login-card">
        <img className="adm-login-logo" src="/logosilent.png" alt="SilentGuard Lab" />
        <h1>Panel Admin</h1>
        <p>Masuk untuk mengatur SilentGuard Lab.</p>
        {error && <div className="error-banner" role="alert"><AdminIcon name="alert" />{error}</div>}
        <form onSubmit={submit}>
          <label htmlFor="adm-username">Username</label>
          <input id="adm-username" autoComplete="username" required value={username} onChange={(event) => setUsername(event.target.value)} />
          <label htmlFor="adm-password">Kata sandi</label>
          <div className="adm-password-control">
            <input id="adm-password" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
            <button type="button" className="adm-password-toggle" aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"} onClick={() => setShowPassword((value) => !value)}>{showPassword ? "Sembunyikan" : "Tampilkan"}</button>
          </div>
          <button className="btn-primary adm-login-submit" type="submit" disabled={busy}>
            {busy ? "Memeriksa..." : "Masuk"}
          </button>
        </form>
        <Link className="adm-back-link" href="/">Kembali ke Dashboard</Link>
      </section>
    </main>
  );
}
