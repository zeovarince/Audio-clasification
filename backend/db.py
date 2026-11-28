"""Akses database SQLite untuk SilentGuard Lab.

Modul ini hanya memakai standard library. Koneksi dibuat per operasi agar aman
dipakai dari threadpool FastAPI.
"""

from __future__ import annotations

import os
import sqlite3
import time
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Mapping, Optional

from security import hash_password

# Cermin dari frontend/lib/config.ts.
# Jika nilai default di config.ts berubah, ubah juga di sini dan jalankan tes
# paritas di backend/tests/test_admin.py.
DEFAULT_SETTINGS: dict[str, int | float] = {
    "threshold1": 60,
    "threshold2": 75,
    "calmHoldSeconds": 3,
    "confirmDelaySeconds": 3,
    "alarmRepeatSeconds": 10,
    "micGain": 2.5,
}

# Kejadian yang tidak diperbarui selama 30 detik dianggap terputus.
EVENT_STALE_SECONDS = 30

HARI_INDONESIA = (
    "Senin",
    "Selasa",
    "Rabu",
    "Kamis",
    "Jumat",
    "Sabtu",
    "Minggu",
)

EVENT_LEVELS = ("Menunggu", "Peringatan 1", "Peringatan 2")
EVENT_STATUSES = ("Selesai", "Berlangsung", "Terputus")

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    admin_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS crowd_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at INTEGER NOT NULL,
    last_update_at INTEGER NOT NULL,
    tanggal TEXT NOT NULL,
    hari TEXT NOT NULL,
    jam_mulai TEXT NOT NULL,
    jam_selesai TEXT,
    jam_puncak TEXT,
    durasi_ramai_detik REAL NOT NULL DEFAULT 0,
    durasi_sangat_ramai_detik REAL NOT NULL DEFAULT 0,
    level_tertinggi TEXT NOT NULL DEFAULT 'Menunggu'
        CHECK (level_tertinggi IN ('Menunggu', 'Peringatan 1', 'Peringatan 2')),
    skor_puncak INTEGER NOT NULL DEFAULT 0,
    skor_rata_rata REAL NOT NULL DEFAULT 0,
    alarm_1 INTEGER NOT NULL DEFAULT 0,
    alarm_2 INTEGER NOT NULL DEFAULT 0,
    jam_alarm_pertama TEXT,
    detik_ke_alarm_pertama REAL,
    rms_dbfs_rata_rata REAL,
    rms_dbfs_maksimum REAL,
    status_kejadian TEXT NOT NULL DEFAULT 'Berlangsung'
        CHECK (status_kejadian IN ('Selesai', 'Berlangsung', 'Terputus')),
    ambang_1 INTEGER NOT NULL,
    ambang_2 INTEGER NOT NULL,
    mic_gain REAL NOT NULL,
    event_token_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_crowd_events_tanggal
    ON crowd_events(tanggal);
CREATE INDEX IF NOT EXISTS idx_crowd_events_status
    ON crowd_events(status_kejadian);
CREATE INDEX IF NOT EXISTS idx_crowd_events_started
    ON crowd_events(started_at);
"""


def get_db_path() -> Path:
    """Mengembalikan lokasi file database.

    DB_PATH menang jika diisi. Default lokal berada di backend/data, sedangkan
    di Docker nilainya diarahkan ke /app/data/silentguard.db lewat env.
    """

    raw_path = os.environ.get("DB_PATH")
    if raw_path:
        return Path(raw_path).expanduser()
    return Path(__file__).resolve().parent / "data" / "silentguard.db"


def connect() -> sqlite3.Connection:
    """Membuka koneksi SQLite baru dengan pengaturan yang konsisten."""

    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=5.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=5000")
    return conn


def utc_now_iso() -> str:
    """Waktu UTC dalam format ISO 8601."""

    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def init_db() -> None:
    """Membuat tabel dan mengisi pengaturan default secara idempotent."""

    now = utc_now_iso()
    with closing(connect()) as conn:
        conn.executescript(SCHEMA_SQL)
        for key, value in DEFAULT_SETTINGS.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value, updated_at) "
                "VALUES (?, ?, ?)",
                (key, str(value), now),
            )
        conn.commit()


def count_admins() -> int:
    with closing(connect()) as conn:
        row = conn.execute("SELECT COUNT(*) AS total FROM admins").fetchone()
        return int(row["total"]) if row is not None else 0


def create_admin(username: str, password_hash: str) -> int:
    """Menyimpan admin baru dan mengembalikan id-nya."""

    with closing(connect()) as conn:
        with conn:
            cursor = conn.execute(
                "INSERT INTO admins (username, password_hash, created_at) "
                "VALUES (?, ?, ?)",
                (username, password_hash, utc_now_iso()),
            )
            return int(cursor.lastrowid)


def get_admin_by_username(username: str) -> Optional[sqlite3.Row]:
    with closing(connect()) as conn:
        return conn.execute(
            "SELECT id, username, password_hash, created_at "
            "FROM admins WHERE username = ?",
            (username,),
        ).fetchone()


def ensure_initial_admin() -> bool:
    """Membuat admin awal dari env jika belum ada admin sama sekali."""

    if count_admins() > 0:
        return False

    username = os.environ.get("ADMIN_USERNAME", "").strip()
    password = os.environ.get("ADMIN_PASSWORD", "")
    if not username or not password:
        print(
            "[SilentGuard Lab] Admin belum dibuat. Isi ADMIN_USERNAME dan "
            "ADMIN_PASSWORD untuk membuat admin awal."
        )
        return False

    create_admin(username, hash_password(password))
    print(f"[SilentGuard Lab] Admin awal '{username}' berhasil dibuat.")
    return True


def create_session(
    admin_id: int,
    token_hash: str,
    created_at: str,
    expires_at: str,
) -> None:
    with closing(connect()) as conn:
        with conn:
            conn.execute(
                "INSERT INTO sessions (token_hash, admin_id, created_at, expires_at) "
                "VALUES (?, ?, ?, ?)",
                (token_hash, admin_id, created_at, expires_at),
            )


def get_session_admin(token_hash: str) -> Optional[sqlite3.Row]:
    """Mengambil admin pemilik sesi yang masih berlaku."""

    with closing(connect()) as conn:
        return conn.execute(
            "SELECT admins.id, admins.username, sessions.expires_at "
            "FROM sessions "
            "JOIN admins ON admins.id = sessions.admin_id "
            "WHERE sessions.token_hash = ? AND sessions.expires_at > ?",
            (token_hash, utc_now_iso()),
        ).fetchone()


def delete_session(token_hash: str) -> None:
    with closing(connect()) as conn:
        with conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))


def delete_expired_sessions() -> None:
    with closing(connect()) as conn:
        with conn:
            conn.execute("DELETE FROM sessions WHERE expires_at <= ?", (utc_now_iso(),))


def _decode_setting(key: str, value: str) -> int | float:
    if key == "micGain":
        return float(value)
    return int(value)


def get_settings() -> dict[str, int | float]:
    """Mengembalikan enam pengaturan dengan tipe angka yang benar."""

    with closing(connect()) as conn:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
    stored = {str(row["key"]): str(row["value"]) for row in rows}
    result: dict[str, int | float] = {}
    for key, default in DEFAULT_SETTINGS.items():
        raw_value = stored.get(key, str(default))
        result[key] = _decode_setting(key, raw_value)
    return result


def get_settings_payload() -> dict[str, Any]:
    """Payload publik GET /settings dan respons setelah perubahan."""

    payload: dict[str, Any] = dict(get_settings())
    with closing(connect()) as conn:
        row = conn.execute("SELECT MAX(updated_at) AS updated_at FROM settings").fetchone()
    payload["updated_at"] = row["updated_at"] if row is not None else None
    return payload


def _write_settings(values: Mapping[str, int | float]) -> None:
    now = utc_now_iso()
    with closing(connect()) as conn:
        with conn:
            for key, value in values.items():
                if key not in DEFAULT_SETTINGS:
                    continue
                conn.execute(
                    "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) "
                    "ON CONFLICT(key) DO UPDATE SET "
                    "value = excluded.value, updated_at = excluded.updated_at",
                    (key, str(value), now),
                )


def update_settings(values: Mapping[str, int | float]) -> dict[str, Any]:
    _write_settings(values)
    return get_settings_payload()


def reset_settings() -> dict[str, Any]:
    _write_settings(DEFAULT_SETTINGS)
    return get_settings_payload()


def lab_utc_offset_hours() -> float:
    """Offset zona waktu lab dari env, default WIB (7 jam)."""

    raw_value = os.environ.get("LAB_UTC_OFFSET_HOURS", "7")
    try:
        return float(raw_value)
    except ValueError:
        return 7.0


def lab_timezone() -> timezone:
    return timezone(timedelta(hours=lab_utc_offset_hours()))


def to_lab_datetime(epoch_seconds: int | float) -> datetime:
    return datetime.fromtimestamp(float(epoch_seconds), tz=lab_timezone())


def format_lab_date(epoch_seconds: int | float) -> str:
    return to_lab_datetime(epoch_seconds).strftime("%Y-%m-%d")


def format_lab_day(epoch_seconds: int | float) -> str:
    return HARI_INDONESIA[to_lab_datetime(epoch_seconds).weekday()]


def format_lab_time(epoch_seconds: int | float) -> str:
    return to_lab_datetime(epoch_seconds).strftime("%H:%M:%S")


def format_lab_datetime_compact(epoch_seconds: int | float) -> str:
    return to_lab_datetime(epoch_seconds).strftime("%Y%m%d-%H%M%S")


def create_crowd_event(
    ambang_1: int,
    ambang_2: int,
    mic_gain: float,
    event_token_hash: str,
    started_at: Optional[int] = None,
) -> tuple[int, int]:
    """Membuat kejadian baru dan mengembalikan id serta epoch mulai."""

    start_epoch = int(time.time()) if started_at is None else int(started_at)
    now_iso = utc_now_iso()
    with closing(connect()) as conn:
        with conn:
            cursor = conn.execute(
                "INSERT INTO crowd_events ("
                "started_at, last_update_at, tanggal, hari, jam_mulai, "
                "ambang_1, ambang_2, mic_gain, event_token_hash, "
                "created_at, updated_at"
                ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    start_epoch,
                    start_epoch,
                    format_lab_date(start_epoch),
                    format_lab_day(start_epoch),
                    format_lab_time(start_epoch),
                    int(ambang_1),
                    int(ambang_2),
                    float(mic_gain),
                    event_token_hash,
                    now_iso,
                    now_iso,
                ),
            )
            return int(cursor.lastrowid), start_epoch


def get_crowd_event(event_id: int) -> Optional[sqlite3.Row]:
    with closing(connect()) as conn:
        return conn.execute(
            "SELECT * FROM crowd_events WHERE id = ?", (int(event_id),)
        ).fetchone()


def update_crowd_event(event_id: int, values: Mapping[str, Any]) -> None:
    """Memperbarui kolom kejadian yang diizinkan."""

    allowed = {
        "last_update_at",
        "jam_selesai",
        "jam_puncak",
        "durasi_ramai_detik",
        "durasi_sangat_ramai_detik",
        "level_tertinggi",
        "skor_puncak",
        "skor_rata_rata",
        "alarm_1",
        "alarm_2",
        "jam_alarm_pertama",
        "detik_ke_alarm_pertama",
        "rms_dbfs_rata_rata",
        "rms_dbfs_maksimum",
        "status_kejadian",
        "updated_at",
    }
    cleaned = {key: value for key, value in values.items() if key in allowed}
    if not cleaned:
        return

    assignments = ", ".join(f"{key} = ?" for key in cleaned)
    params = list(cleaned.values()) + [int(event_id)]
    with closing(connect()) as conn:
        with conn:
            conn.execute(
                f"UPDATE crowd_events SET {assignments} WHERE id = ?",
                params,
            )


def mark_interrupted_events(
    only_stale: bool = True,
    now_epoch: Optional[int] = None,
) -> int:
    """Menandai kejadian Berlangsung sebagai Terputus.

    only_stale=True hanya menandai kejadian yang sudah lama tidak diperbarui.
    only_stale=False dipakai saat startup untuk menutup semua kejadian aktif.
    """

    current_epoch = int(time.time()) if now_epoch is None else int(now_epoch)
    if only_stale:
        condition = "status_kejadian = 'Berlangsung' AND last_update_at < ?"
        params: tuple[Any, ...] = (current_epoch - EVENT_STALE_SECONDS,)
    else:
        condition = "status_kejadian = 'Berlangsung'"
        params = ()

    with closing(connect()) as conn:
        rows = conn.execute(
            f"SELECT id, last_update_at FROM crowd_events WHERE {condition}",
            params,
        ).fetchall()
        with conn:
            for row in rows:
                conn.execute(
                    "UPDATE crowd_events SET "
                    "status_kejadian = 'Terputus', jam_selesai = ?, updated_at = ? "
                    "WHERE id = ?",
                    (
                        format_lab_time(int(row["last_update_at"])),
                        utc_now_iso(),
                        int(row["id"]),
                    ),
                )
        return len(rows)


def query_crowd_events(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    level: Optional[str] = None,
    status_kejadian: Optional[str] = None,
    limit: Optional[int] = None,
    offset: int = 0,
    ascending: bool = False,
) -> tuple[list[sqlite3.Row], int]:
    """Mengambil kejadian dengan filter, paginasi, dan urutan waktu."""

    clauses: list[str] = []
    params: list[Any] = []
    if date_from:
        clauses.append("tanggal >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("tanggal <= ?")
        params.append(date_to)
    if level:
        clauses.append("level_tertinggi = ?")
        params.append(level)
    if status_kejadian:
        clauses.append("status_kejadian = ?")
        params.append(status_kejadian)

    where_clause = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    direction = "ASC" if ascending else "DESC"

    with closing(connect()) as conn:
        total_row = conn.execute(
            f"SELECT COUNT(*) AS total FROM crowd_events {where_clause}",
            list(params),
        ).fetchone()
        total = int(total_row["total"]) if total_row is not None else 0

        query = (
            f"SELECT * FROM crowd_events {where_clause} "
            f"ORDER BY started_at {direction}, id {direction}"
        )
        query_params = list(params)
        if limit is not None:
            query += " LIMIT ? OFFSET ?"
            query_params.extend([int(limit), int(offset)])

        rows = conn.execute(query, query_params).fetchall()
        return rows, total
